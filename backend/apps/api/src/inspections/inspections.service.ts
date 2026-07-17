import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InspectionStatus, Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { SemaphoreService } from '../semaphore/semaphore.service';
import { CreateInspectionDto } from './dto/create-inspection.dto';
import { ListInspectionsQueryDto } from './dto/list-inspections-query.dto';
import { UpdateLabConfirmationDto } from './dto/update-lab-confirmation.dto';

@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly semaphoreService: SemaphoreService,
  ) {}

  async create(dto: CreateInspectionDto, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({ where: { id: dto.lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    const photo = await this.prisma.photo.findUnique({
      where: { id: dto.photoId },
    });
    if (!photo || photo.lotId !== dto.lotId) {
      throw new NotFoundException('Photo not found for this lot.');
    }

    const inspection = await this.prisma.inspection.create({
      data: {
        lotId: dto.lotId,
        photoId: dto.photoId,
        conductedById: requestUser.sub,
        status: dto.status ?? InspectionStatus.COMPLETED,
        wssvDetected: dto.wssvDetected,
        wssvConfidence: dto.wssvConfidence,
        wssvLesionCount: dto.wssvLesionCount,
        wssvModelVersion: dto.wssvModelVersion,
        metabisulfiteEstimated: dto.metabisulfiteEstimated,
        metabisulfiteMin: dto.metabisulfiteMin,
        metabisulfiteMax: dto.metabisulfiteMax,
        metabisulfiteModelVersion: dto.metabisulfiteModelVersion,
      },
      include: {
        photo: true,
        lot: true,
      },
    });

    await this.prisma.lot.update({
      where: { id: dto.lotId },
      data: { status: 'INSPECTED' },
    });

    const marketStatuses = await this.semaphoreService.recalculateForInspection(
      inspection.id,
    );

    return {
      ...inspection,
      marketStatuses,
    };
  }

  async findAll(
    query: ListInspectionsQueryDto,
    requestUser: AuthenticatedUser,
  ) {
    const companyScope =
      requestUser.role === Role.ADMIN
        ? undefined
        : (requestUser.companyId ?? '__no-company__');

    return this.prisma.inspection.findMany({
      where: {
        lotId: query.lotId,
        lot: {
          companyId: companyScope,
        },
      },
      include: {
        lot: {
          include: {
            company: true,
          },
        },
        photo: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, requestUser: AuthenticatedUser) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id },
      include: {
        photo: true,
        lot: true,
      },
    });

    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    this.assertCanAccessCompany(inspection.lot.companyId, requestUser);
    return inspection;
  }

  async listByLot(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    this.assertCanAccessCompany(lot.companyId, requestUser);

    return this.prisma.inspection.findMany({
      where: { lotId },
      include: {
        photo: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateLabConfirmation(
    id: string,
    dto: UpdateLabConfirmationDto,
    requestUser: AuthenticatedUser,
  ) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id },
      include: { lot: true },
    });

    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    this.assertCanAccessCompany(inspection.lot.companyId, requestUser);

    return this.applyLabResult(id, dto);
  }

  async applyLabResult(id: string, dto: UpdateLabConfirmationDto) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id },
    });

    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    const updated = await this.prisma.inspection.update({
      where: { id },
      data: {
        labConfirmed: dto.labConfirmed ?? true,
        labMetabisulfite: dto.labMetabisulfite,
        labWssvResult: dto.labWssvResult,
        labReportRef: dto.labReportRef,
        labConfirmedAt: new Date(),
      },
    });

    const marketStatuses =
      await this.semaphoreService.recalculateForInspection(id);

    return {
      ...updated,
      marketStatuses,
    };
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
        'You cannot access inspections from another company.',
      );
    }
  }
}
