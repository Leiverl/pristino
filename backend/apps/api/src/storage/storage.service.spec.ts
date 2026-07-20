import { BadRequestException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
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
    utils: {
      private_download_url: jest
        .fn()
        .mockReturnValue(
          'https://api.cloudinary.com/v1_1/test/image/download?signed=true',
        ),
    },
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
    values.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    values.CLOUDINARY_API_KEY = 'test-key';
    values.CLOUDINARY_API_SECRET = 'test-secret';
    service = new StorageService(configService);
  });

  it('uploads to Cloudinary and returns the key', async () => {
    const key = await service.upload(
      'lots/lot-1/photo.jpg',
      Buffer.from('photo'),
      'image/jpeg',
    );

    expect(key).toBe('lots/lot-1/photo.jpg');
    expect(cloudinary.uploader.upload_stream).toHaveBeenCalledWith(
      expect.objectContaining({
        public_id: 'lots/lot-1/photo',
        resource_type: 'image',
        type: 'authenticated',
      }),
      expect.any(Function),
    );
  });

  it('trims Cloudinary variables before configuring the SDK', async () => {
    values.CLOUDINARY_CLOUD_NAME = ' test-cloud ';
    values.CLOUDINARY_API_KEY = ' test-key ';
    values.CLOUDINARY_API_SECRET = ' test-secret ';

    await service.upload(
      'lots/lot-1/photo.jpg',
      Buffer.from('photo'),
      'image/jpeg',
    );

    expect(cloudinary.config).toHaveBeenCalledWith({
      cloud_name: 'test-cloud',
      api_key: 'test-key',
      api_secret: 'test-secret',
    });
  });

  it('returns an actionable message when Cloudinary rejects credentials', async () => {
    const logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const uploadStream = cloudinary.uploader.upload_stream as jest.Mock;
    uploadStream.mockImplementationOnce(
      (_opts: unknown, callback: (error: unknown) => void) => {
        const stream = new Writable({
          write(_chunk: unknown, _encoding: string, next: () => void) {
            next();
          },
        });
        stream.on('finish', () =>
          callback({ http_code: 401, message: 'Invalid Signature test-key' }),
        );
        return stream;
      },
    );

    await expect(
      service.upload(
        'lots/lot-1/photo.jpg',
        Buffer.from('photo'),
        'image/jpeg',
      ),
    ).rejects.toThrow(
      'Cloudinary rechazo las credenciales. Verifica CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET en Railway.',
    );
    expect(logError).toHaveBeenCalledWith(
      'Cloudinary upload failed (HTTP 401): Invalid Signature [REDACTED]',
    );
  });

  it('rejects an empty upload before contacting Cloudinary', async () => {
    await expect(
      service.upload('lots/lot-1/photo.jpg', Buffer.alloc(0), 'image/jpeg'),
    ).rejects.toThrow('La fotografia recibida esta vacia.');

    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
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

    expect(result).toContain('api.cloudinary.com');
    expect(cloudinary.utils.private_download_url).toHaveBeenCalledWith(
      'lots/lot-1/photo',
      'jpg',
      expect.objectContaining({
        resource_type: 'image',
        type: 'authenticated',
      }),
    );
  });

  it('creates a signed Cloudinary URL with custom expiry', async () => {
    const result = await service.createSignedUrl('lots/lot-1/photo.jpg', 120);

    expect(result).toContain('api.cloudinary.com');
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
