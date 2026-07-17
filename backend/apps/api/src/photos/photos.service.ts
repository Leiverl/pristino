import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreatePhotoDto } from './dto/create-photo.dto';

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

    return this.prisma.photo.create({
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
  }

  async create(
    lotId: string,
    dto: CreatePhotoDto,
    requestUser: AuthenticatedUser,
  ) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    return this.prisma.photo.create({
      data: {
        lotId,
        filePath: dto.filePath,
        thumbnailPath: dto.thumbnailPath,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
        takenAt: dto.takenAt ? new Date(dto.takenAt) : undefined,
      },
    });
  }

  async listByLot(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    return this.prisma.photo.findMany({
      where: { lotId },
      orderBy: { takenAt: 'desc' },
    });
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
    return photo;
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
