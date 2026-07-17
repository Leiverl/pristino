import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  const values: Record<string, string> = {
    SUPABASE_URL: 'https://project.supabase.co/rest/v1/',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    SUPABASE_STORAGE_BUCKET: 'private-files',
  };
  const configService = {
    get: jest.fn((name: string) => values[name]),
  } as unknown as ConfigService;
  let service: StorageService;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new StorageService(configService);
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it('uploads to the existing private bucket without upsert and returns the key', async () => {
    mockPrivateBucket(fetchMock);
    fetchMock.mockResolvedValueOnce({ ok: true } as Response);

    const key = await service.upload(
      'lots/lot-1/photo.jpg',
      Buffer.from('photo'),
      'image/jpeg',
    );

    expect(key).toBe('lots/lot-1/photo.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://project.supabase.co/storage/v1/object/private-files/lots/lot-1/photo.jpg',
    );
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
    expect(fetchMock.mock.calls[1]?.[1]?.headers).not.toHaveProperty(
      'x-upsert',
    );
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
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates a short-lived signed URL by default', async () => {
    mockPrivateBucket(fetchMock);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({
        signedURL:
          '/object/sign/private-files/lots/lot-1/photo.jpg?token=token',
      }),
    } as unknown as Response);

    const result = await service.createSignedUrl('lots/lot-1/photo.jpg');

    expect(result).toBe(
      'https://project.supabase.co/storage/v1/object/sign/private-files/lots/lot-1/photo.jpg?token=token',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/storage/v1/object/sign/private-files/lots/lot-1/photo.jpg',
      expect.objectContaining({ body: JSON.stringify({ expiresIn: 300 }) }),
    );
  });

  it('signs legacy public Supabase paths after the bucket is made private', async () => {
    mockPrivateBucket(fetchMock);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({
        signedURL:
          '/object/sign/private-files/lots/lot-1/photo.jpg?token=token',
      }),
    } as unknown as Response);

    await service.createSignedUrl(
      'https://project.supabase.co/storage/v1/object/public/private-files/lots/lot-1/photo.jpg',
    );

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://project.supabase.co/storage/v1/object/sign/private-files/lots/lot-1/photo.jpg',
      expect.any(Object),
    );
  });

  it('removes one exact object key', async () => {
    mockPrivateBucket(fetchMock);
    fetchMock.mockResolvedValueOnce({ ok: true } as Response);

    await service.remove('lots/lot-1/photo.jpg');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/storage/v1/object/private-files',
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ prefixes: ['lots/lot-1/photo.jpg'] }),
      }),
    );
  });

  it('refuses to use a public bucket', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({ public: true }),
    } as unknown as Response);

    await expect(
      service.upload(
        'lots/lot-1/photo.jpg',
        Buffer.from('photo'),
        'image/jpeg',
      ),
    ).rejects.toThrow('bucket must be private');
  });
});

function mockPrivateBucket(fetchMock: jest.SpiedFunction<typeof fetch>) {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: jest.fn().mockResolvedValue({ public: false }),
  } as unknown as Response);
}
