import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';
import { PhotosService } from './photos.service';

describe('PhotosService', () => {
  const requestUser: AuthenticatedUser = {
    sub: 'user-1',
    sid: 'session-1',
    email: 'user@example.com',
    name: 'User',
    role: Role.SUPERVISOR,
    companyId: 'company-1',
  };
  const prisma = {
    lot: { findUnique: jest.fn() },
    photo: { create: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
  };
  const storage = {
    upload: jest.fn(),
    createSignedUrl: jest.fn(),
    remove: jest.fn(),
  };
  let service: PhotosService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PhotosService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  it('best-effort removes an uploaded object when photo creation fails', async () => {
    const databaseError = new Error('database unavailable');
    prisma.lot.findUnique.mockResolvedValue({ companyId: 'company-1' });
    storage.upload.mockResolvedValue('lots/lot-1/photo.jpg');
    prisma.photo.create.mockRejectedValue(databaseError);
    storage.remove.mockRejectedValue(new Error('cleanup failed'));

    await expect(
      service.upload(
        'lot-1',
        {
          buffer: Buffer.from('photo'),
          mimetype: 'image/jpeg',
          originalname: 'photo.jpg',
          size: 5,
        } as Express.Multer.File,
        requestUser,
      ),
    ).rejects.toBe(databaseError);
    expect(storage.remove).toHaveBeenCalledWith('lots/lot-1/photo.jpg');
  });

  it('returns signed full-size and thumbnail paths after tenant authorization', async () => {
    prisma.lot.findUnique.mockResolvedValue({ companyId: 'company-1' });
    prisma.photo.findMany.mockResolvedValue([
      {
        id: 'photo-1',
        filePath: 'lots/lot-1/photo.jpg',
        thumbnailPath: 'lots/lot-1/photo-thumb.jpg',
      },
    ]);
    storage.createSignedUrl
      .mockResolvedValueOnce('https://signed.example/photo')
      .mockResolvedValueOnce('https://signed.example/thumb');

    await expect(service.listByLot('lot-1', requestUser)).resolves.toEqual([
      {
        id: 'photo-1',
        filePath: 'https://signed.example/photo',
        thumbnailPath: 'https://signed.example/thumb',
      },
    ]);
  });

  it('does not query or sign photos before tenant authorization', async () => {
    prisma.lot.findUnique.mockResolvedValue({ companyId: 'company-2' });

    await expect(
      service.listByLot('lot-1', requestUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.photo.findMany).not.toHaveBeenCalled();
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
  });
});
