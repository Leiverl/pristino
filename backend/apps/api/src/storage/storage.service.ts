import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { access, mkdir, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';

const DEFAULT_SIGNED_URL_EXPIRY_SECONDS = 300;
const MAX_SIGNED_URL_EXPIRY_SECONDS = 3600;
const LOCAL_KEY_PREFIX = 'local/';
const SAFE_OBJECT_KEY =
  /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

@Injectable()
export class StorageService {
  private bucketVerification?: Promise<void>;

  constructor(private readonly configService: ConfigService) {}

  async upload(key: string, data: Buffer, contentType: string) {
    assertSafeObjectKey(key);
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
        'Supabase Storage is not configured.',
      );
    }
  }

  private getLocalFilePath(key: string) {
    return join(process.cwd(), '.uploads', key);
  }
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
