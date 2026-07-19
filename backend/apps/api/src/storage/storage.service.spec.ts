import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Writable } from 'stream';
import { StorageService } from './storage.service';

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: {
      upload_stream: jest.fn(
        (_opts: unknown, cb: (err: unknown, result: unknown) => void) => {
          const stream = new Writable({
            write(_chunk: unknown, _encoding: string, next: () => void) {
              next();
            },
          });
          stream.on('finish', () => cb(null, { public_id: 'test' }));
          return stream;
        },
      ),
      destroy: jest.fn().mockResolvedValue({ result: 'ok' }),
    },
    url: jest
      .fn()
      .mockReturnValue(
        'https://res.cloudinary.com/test/image/authenticated/s--sig--/v1/test',
      ),
  },
}));

describe('StorageService', () => {
  const values: Record<string, string> = {
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
  };
  const configService = {
    get: jest.fn((name: string) => values[name]),
  } as unknown as ConfigService;
  let service: StorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new StorageService(configService);
  });

  it('uploads to Cloudinary and returns the key', async () => {
    const key = await service.upload(
      'lots/lot-1/photo.jpg',
      Buffer.from('photo'),
      'image/jpeg',
    );

    expect(key).toBe('lots/lot-1/photo.jpg');
  });

  it.each([
    '../photo.jpg',
    '/photo.jpg',
    'lots\\photo.jpg',
    'lots//photo.jpg',
    'lots/./photo.jpg',
  ])('rejects unsafe object key %s', async (key) => {
    await expect(
      service.upload(key, Buffer.from('photo'), 'image/jpeg'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a signed Cloudinary URL with default expiry', async () => {
    const result = await service.createSignedUrl('lots/lot-1/photo.jpg');

    expect(result).toContain('res.cloudinary.com');
  });

  it('creates a signed Cloudinary URL with custom expiry', async () => {
    const result = await service.createSignedUrl('lots/lot-1/photo.jpg', 120);

    expect(result).toContain('res.cloudinary.com');
  });

  it('rejects invalid expiry', async () => {
    await expect(
      service.createSignedUrl('lots/lot-1/photo.jpg', 99999),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('removes one exact object key from Cloudinary', async () => {
    await service.remove('lots/lot-1/photo.jpg');
  });

  it('handles remove of non-existent key gracefully', async () => {
    await service.remove('lots/nonexistent/photo.jpg');
  });
});
