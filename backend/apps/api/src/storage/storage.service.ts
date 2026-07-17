import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, writeFile } from 'fs/promises';
import { dirname, join } from 'path';

@Injectable()
export class StorageService {
  private bucketReady = false;

  constructor(private readonly configService: ConfigService) {}

  async upload(path: string, data: Buffer, contentType: string) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const serviceRoleKey = this.configService.get<string>(
      'SUPABASE_SERVICE_ROLE_KEY',
    );
    const bucket =
      this.configService.get<string>('SUPABASE_STORAGE_BUCKET') ??
      'pristino-files';

    if (supabaseUrl && serviceRoleKey) {
      await this.ensureBucket(supabaseUrl, serviceRoleKey, bucket);
      const response = await fetch(
        `${supabaseUrl}/storage/v1/object/${bucket}/${encodePath(path)}`,
        {
          method: 'POST',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            'Content-Type': contentType,
            'x-upsert': 'true',
          },
          body: new Uint8Array(data),
        },
      );

      if (!response.ok) {
        throw new InternalServerErrorException(
          'Could not upload file to Supabase Storage.',
        );
      }

      return `${supabaseUrl}/storage/v1/object/public/${bucket}/${encodePath(path)}`;
    }

    if (process.env.NODE_ENV === 'production') {
      throw new InternalServerErrorException(
        'Supabase Storage is not configured.',
      );
    }

    const filePath = join(process.cwd(), '.uploads', path);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
    return `file://${filePath.replaceAll('\\', '/')}`;
  }

  private async ensureBucket(url: string, key: string, bucket: string) {
    if (this.bucketReady) {
      return;
    }

    const response = await fetch(`${url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: true,
        file_size_limit: 10 * 1024 * 1024,
        allowed_mime_types: ['image/jpeg', 'image/png', 'application/pdf'],
      }),
    });

    if (!response.ok && response.status !== 409) {
      throw new InternalServerErrorException(
        'Could not initialize Supabase Storage bucket.',
      );
    }

    this.bucketReady = true;
  }
}

function encodePath(path: string) {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}
