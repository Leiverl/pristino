import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v2 as cloudinary } from 'cloudinary';
import { access, mkdir, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { Writable } from 'stream';

const DEFAULT_SIGNED_URL_EXPIRY_SECONDS = 300;
const MAX_SIGNED_URL_EXPIRY_SECONDS = 3600;
const LOCAL_KEY_PREFIX = 'local/';
const SAFE_OBJECT_KEY =
  /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private cloudinaryInitialized = false;
  private bucketVerification?: Promise<void>;
  private s3Client: S3Client | null = null;

  constructor(private readonly configService: ConfigService) {}

  async upload(key: string, data: Buffer, contentType: string) {
    assertSafeObjectKey(key);

    const s3Config = this.getS3Config();
    if (s3Config) {
      if (data.length === 0) {
        throw new BadRequestException(
          'La fotografia recibida esta vacia. Capturala nuevamente.',
        );
      }
      await this.getS3Client(s3Config.region).send(
        new PutObjectCommand({
          Bucket: s3Config.bucket,
          Key: key,
          Body: data,
          ContentType: contentType,
        }),
      );
      return key;
    }

    const cloudinaryConfig = this.getCloudinaryConfig();

    if (cloudinaryConfig) {
      this.initCloudinary(cloudinaryConfig);
      await this.cloudinaryUpload(
        this.keyToPublicId(key),
        data,
        cloudinaryConfig,
      );
      return key;
    }

    const config = this.getSupabaseConfig();

    if (config) {
      await this.ensurePrivateBucket(config);
      const response = await fetch(
        `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}/${encodePath(key)}`,
        {
          method: 'POST',
          headers: this.getHeaders(config.key, contentType),
          body: new Uint8Array(data),
        },
      );

      if (!response.ok) {
        throw new InternalServerErrorException(
          'Could not upload file to Supabase Storage.',
        );
      }

      return key;
    }

    this.assertLocalFallbackAllowed();
    const localKey = `${LOCAL_KEY_PREFIX}${key}`;
    const filePath = this.getLocalFilePath(localKey);

    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
    return localKey;
  }

  async createSignedUrl(
    key: string,
    expiresInSeconds = DEFAULT_SIGNED_URL_EXPIRY_SECONDS,
  ) {
    assertValidExpiry(expiresInSeconds);

    if (key.startsWith(LOCAL_KEY_PREFIX)) {
      assertSafeObjectKey(key);
      this.assertLocalFallbackAllowed();
      await access(this.getLocalFilePath(key));
      const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
      return `local://${encodePath(key)}?expires=${expiresAt}`;
    }

    const s3Config = this.getS3Config();
    if (s3Config) {
      return getSignedUrl(
        this.getS3Client(s3Config.region),
        new GetObjectCommand({ Bucket: s3Config.bucket, Key: key }),
        { expiresIn: expiresInSeconds },
      );
    }

    const cloudinaryConfig = this.getCloudinaryConfig();

    if (cloudinaryConfig) {
      this.initCloudinary(cloudinaryConfig);
      const publicId = this.keyToPublicId(key);
      const format = this.keyToFormat(key);
      const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
      return cloudinary.utils.private_download_url(publicId, format, {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: expiresAt,
      });
    }

    const config = this.getSupabaseConfig();
    if (!config) {
      this.assertLocalFallbackAllowed();
      throw new InternalServerErrorException('Storage object is unavailable.');
    }

    await this.ensurePrivateBucket(config);
    const objectKey = normalizeStoredKey(key, config);
    assertSafeObjectKey(objectKey);

    const response = await fetch(
      `${config.url}/storage/v1/object/sign/${encodeURIComponent(config.bucket)}/${encodePath(objectKey)}`,
      {
        method: 'POST',
        headers: this.getHeaders(config.key, 'application/json'),
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
      },
    );

    if (!response.ok) {
      throw new InternalServerErrorException(
        'Could not create a signed Storage URL.',
      );
    }

    const result: unknown = await response.json();
    const signedPath = getSignedPath(result);
    if (!signedPath) {
      throw new InternalServerErrorException(
        'Supabase Storage returned an invalid signed URL.',
      );
    }

    if (/^https?:\/\//i.test(signedPath)) {
      return signedPath;
    }

    return `${config.url}/storage/v1${signedPath.startsWith('/') ? '' : '/'}${signedPath}`;
  }

  async remove(key: string) {
    assertSafeObjectKey(key);

    if (key.startsWith(LOCAL_KEY_PREFIX)) {
      this.assertLocalFallbackAllowed();
      try {
        await unlink(this.getLocalFilePath(key));
      } catch (error) {
        if (!isFileNotFoundError(error)) {
          throw error;
        }
      }
      return;
    }

    const s3Config = this.getS3Config();
    if (s3Config) {
      await this.getS3Client(s3Config.region).send(
        new DeleteObjectCommand({ Bucket: s3Config.bucket, Key: key }),
      );
      return;
    }

    const cloudinaryConfig = this.getCloudinaryConfig();

    if (cloudinaryConfig) {
      this.initCloudinary(cloudinaryConfig);
      const publicId = this.keyToPublicId(key);
      await cloudinary.uploader.destroy(publicId, {
        type: 'authenticated',
        resource_type: 'image',
      });
      return;
    }

    const config = this.getSupabaseConfig();
    if (!config) {
      this.assertLocalFallbackAllowed();
      return;
    }

    await this.ensurePrivateBucket(config);

    const response = await fetch(
      `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}`,
      {
        method: 'DELETE',
        headers: this.getHeaders(config.key, 'application/json'),
        body: JSON.stringify({ prefixes: [key] }),
      },
    );

    if (!response.ok) {
      throw new InternalServerErrorException(
        'Could not remove file from Supabase Storage.',
      );
    }
  }

  private getS3Config() {
    const bucket = this.configService.get<string>('BUCKET_NAME')?.trim();
    const region = this.configService.get<string>('BUCKET_REGION')?.trim();
    if (!bucket || !region) return null;
    return { bucket, region };
  }

  private getS3Client(region: string) {
    if (!this.s3Client) {
      this.s3Client = new S3Client({ region });
    }
    return this.s3Client;
  }

  private getCloudinaryConfig() {
    const cloudName = this.configService
      .get<string>('CLOUDINARY_CLOUD_NAME')
      ?.trim();
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY')?.trim();
    const apiSecret = this.configService
      .get<string>('CLOUDINARY_API_SECRET')
      ?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
      return null;
    }

    return { cloudName, apiKey, apiSecret };
  }

  private initCloudinary(config: {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
  }) {
    if (this.cloudinaryInitialized) return;
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
    });
    this.cloudinaryInitialized = true;
  }

  private cloudinaryUpload(
    publicId: string,
    data: Buffer,
    config: { cloudName: string; apiKey: string; apiSecret: string },
  ) {
    if (data.length === 0) {
      throw new BadRequestException(
        'La fotografia recibida esta vacia. Capturala nuevamente.',
      );
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const rejectUpload = (error: unknown) => {
        if (settled) return;
        settled = true;
        const details = getCloudinaryErrorDetails(error);
        const safeDetail = redactCloudinarySecrets(details.message, config);
        this.logger.error(
          `Cloudinary upload failed (HTTP ${details.httpCode ?? 'unknown'}): ${safeDetail}`,
        );
        reject(
          new InternalServerErrorException(cloudinaryClientMessage(details)),
        );
      };

      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: publicId,
          type: 'authenticated',
          resource_type: 'image',
        },
        (error) => {
          if (error) {
            rejectUpload(error);
          } else {
            if (settled) return;
            settled = true;
            resolve();
          }
        },
      );

      if (stream instanceof Writable) {
        stream.once('error', rejectUpload);
        stream.end(data);
      } else {
        rejectUpload(new Error('Upload stream is not writable.'));
      }
    });
  }

  private keyToPublicId(key: string): string {
    return key.replace(/\.[^/.]+$/, '');
  }

  private keyToFormat(key: string): string {
    const extension = key.match(/\.([A-Za-z0-9]+)$/)?.[1];
    if (!extension) {
      throw new BadRequestException('Storage object format is missing.');
    }
    return extension.toLowerCase();
  }

  private getSupabaseConfig() {
    const configuredUrl = this.configService.get<string>('SUPABASE_URL');
    let url: string | undefined;
    if (configuredUrl) {
      try {
        url = new URL(configuredUrl).origin;
      } catch {
        throw new InternalServerErrorException('SUPABASE_URL is invalid.');
      }
    }
    const key = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');

    if (!url || !key) {
      return null;
    }

    return {
      url,
      key,
      bucket:
        this.configService.get<string>('SUPABASE_STORAGE_BUCKET') ??
        'pristino-files',
    };
  }

  private ensurePrivateBucket(config: {
    url: string;
    key: string;
    bucket: string;
  }) {
    this.bucketVerification ??= (async () => {
      const response = await fetch(
        `${config.url}/storage/v1/bucket/${encodeURIComponent(config.bucket)}`,
        { headers: this.getHeaders(config.key, 'application/json') },
      );
      if (!response.ok) {
        throw new InternalServerErrorException(
          'Could not verify the Supabase Storage bucket.',
        );
      }

      const bucket: unknown = await response.json();
      if (
        !bucket ||
        typeof bucket !== 'object' ||
        (bucket as { public?: unknown }).public !== false
      ) {
        throw new InternalServerErrorException(
          'Supabase Storage bucket must be private.',
        );
      }
    })();

    return this.bucketVerification;
  }

  private getHeaders(key: string, contentType: string) {
    return {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': contentType,
    };
  }

  private assertLocalFallbackAllowed() {
    if (process.env.NODE_ENV === 'production') {
      throw new InternalServerErrorException(
        'Cloud storage is not configured.',
      );
    }
  }

  private getLocalFilePath(key: string) {
    return join(process.cwd(), '.uploads', key);
  }
}

type CloudinaryErrorDetails = {
  httpCode?: number;
  message: string;
};

function getCloudinaryErrorDetails(error: unknown): CloudinaryErrorDetails {
  if (!error || typeof error !== 'object') {
    return { message: 'Unknown Cloudinary error.' };
  }

  const value = error as Record<string, unknown>;
  return {
    httpCode: typeof value.http_code === 'number' ? value.http_code : undefined,
    message:
      typeof value.message === 'string'
        ? value.message
        : 'Unknown Cloudinary error.',
  };
}

function cloudinaryClientMessage(error: CloudinaryErrorDetails) {
  if (
    error.httpCode === 401 ||
    error.httpCode === 403 ||
    error.httpCode === 404 ||
    /invalid signature|unknown api[_ ]key|api[_ ]key|authentication|cloud[_ ]name/i.test(
      error.message,
    )
  ) {
    return 'Cloudinary rechazo las credenciales. Verifica CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET en Railway.';
  }

  if (
    error.httpCode === 400 &&
    /empty|image|format|file|resource type/i.test(error.message)
  ) {
    return 'Cloudinary rechazo el archivo de imagen. Captura la foto nuevamente.';
  }

  if (error.httpCode === 420 || error.httpCode === 429) {
    return 'Cloudinary alcanzo temporalmente su limite de carga. Intenta nuevamente en unos minutos.';
  }

  return 'Cloudinary no pudo almacenar la foto. Revisa los logs del servicio API en Railway.';
}

function redactCloudinarySecrets(
  message: string,
  config: { cloudName: string; apiKey: string; apiSecret: string },
) {
  return [config.apiSecret, config.apiKey].reduce(
    (safeMessage, secret) => safeMessage.replaceAll(secret, '[REDACTED]'),
    message,
  );
}

function assertSafeObjectKey(key: string) {
  if (
    typeof key !== 'string' ||
    key.length > 1024 ||
    !SAFE_OBJECT_KEY.test(key)
  ) {
    throw new BadRequestException('Storage object key is invalid.');
  }
}

function assertValidExpiry(expiresInSeconds: number) {
  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds <= 0 ||
    expiresInSeconds > MAX_SIGNED_URL_EXPIRY_SECONDS
  ) {
    throw new BadRequestException(
      `Signed URL expiry must be between 1 and ${MAX_SIGNED_URL_EXPIRY_SECONDS} seconds.`,
    );
  }
}

function getSignedPath(result: unknown) {
  if (!result || typeof result !== 'object') {
    return null;
  }

  const payload = result as Record<string, unknown>;
  if (typeof payload.signedURL === 'string') {
    return payload.signedURL;
  }

  return typeof payload.signedUrl === 'string' ? payload.signedUrl : null;
}

function normalizeStoredKey(
  value: string,
  config: { url: string; bucket: string },
) {
  const legacyPrefix = `${config.url}/storage/v1/object/public/${encodeURIComponent(config.bucket)}/`;
  if (!value.startsWith(legacyPrefix)) {
    return value;
  }

  try {
    return value
      .slice(legacyPrefix.length)
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .join('/');
  } catch {
    throw new BadRequestException('Storage object key is invalid.');
  }
}

function isFileNotFoundError(error: unknown) {
  return (
    error instanceof Error &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  );
}

function encodePath(path: string) {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}
