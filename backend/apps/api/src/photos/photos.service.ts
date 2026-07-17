import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

@Injectable()
export class PhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async upload(
    lotId: string,
    file: Express.Multer.File,
    requestUser: AuthenticatedUser,
  ) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);
    const extension = file.mimetype === 'image/png' ? 'png' : 'jpg';
    const path = `lots/${lotId}/${Date.now()}-${randomUUID()}.${extension}`;
    const filePath = await this.storage.upload(
      path,
      file.buffer,
      file.mimetype,
    );

    try {
      return await this.prisma.photo.create({
        data: {
          lotId,
          filePath,
          metadata: {
            originalName: file.originalname,
            size: file.size,
            mimeType: file.mimetype,
          },
        },
      });
    } catch (error) {
      try {
        await this.storage.remove(filePath);
      } catch {
        // Keep the database failure as the primary error; cleanup is best effort.
      }
      throw error;
    }
  }

  async listByLot(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    const photos = await this.prisma.photo.findMany({
      where: { lotId },
      orderBy: { takenAt: 'desc' },
    });

    return Promise.all(photos.map((photo) => this.withSignedPaths(photo)));
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const photo = await this.prisma.photo.findUnique({
      where: { id },
      include: { lot: true },
    });

    if (!photo) {
      throw new NotFoundException('Photo not found.');
    }

    this.assertCanAccessCompany(photo.lot.companyId, requestUser);
    return this.withSignedPaths(photo);
  }

  private async withSignedPaths<
    T extends { filePath: string; thumbnailPath: string | null },
  >(photo: T): Promise<T> {
    const [filePath, thumbnailPath] = await Promise.all([
      this.storage.createSignedUrl(photo.filePath),
      photo.thumbnailPath
        ? this.storage.createSignedUrl(photo.thumbnailPath)
        : Promise.resolve(null),
    ]);

    return { ...photo, filePath, thumbnailPath };
  }

  private assertCanAccessCompany(
    companyId: string,
    requestUser: AuthenticatedUser,
  ) {
    if (requestUser.role === Role.ADMIN) {
      return;
    }

    if (!requestUser.companyId || requestUser.companyId !== companyId) {
      throw new ForbiddenException(
        'You cannot access photos from another company.',
      );
    }
  }
}
