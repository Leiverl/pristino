import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InspectionStatus, Prisma, ResultSource, Role } from '@prisma/client';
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
    this.validateSource(dto);

    if (dto.clientRequestId) {
      const existing = await this.findByClientRequestId(
        dto.clientRequestId,
        dto,
        requestUser,
      );
      if (existing) {
        return existing;
      }
    }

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

    let inspection;
    try {
      inspection = await this.prisma.$transaction(async (tx) => {
        const created = await tx.inspection.create({
          data: {
            clientRequestId: dto.clientRequestId,
            lotId: dto.lotId,
            photoId: dto.photoId,
            conductedById: requestUser.sub,
            status: dto.status ?? InspectionStatus.COMPLETED,
            source: dto.source ?? ResultSource.MANUAL,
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

        await tx.lot.update({
          where: { id: dto.lotId },
          data: { status: 'INSPECTED' },
        });
        await tx.report.updateMany({
          where: { lotId: dto.lotId, supersededAt: null },
          data: { supersededAt: new Date() },
        });
        return created;
      });
    } catch (error) {
      if (dto.clientRequestId && isUniqueConstraintError(error)) {
        const existing = await this.findByClientRequestId(
          dto.clientRequestId,
          dto,
          requestUser,
        );
        if (existing) {
          return existing;
        }
      }
      throw error;
    }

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
    return this.prisma.$transaction((tx) =>
      this.applyLabResultInTransaction(id, dto, tx),
    );
  }

  async applyLabResultInTransaction(
    id: string,
    dto: UpdateLabConfirmationDto,
    tx: Prisma.TransactionClient,
    preventOverwrite = false,
  ) {
    const inspection = await tx.inspection.findUnique({ where: { id } });
    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    if (preventOverwrite && inspection.labConfirmed) {
      throw new ConflictException(
        'This inspection already has a confirmed laboratory result.',
      );
    }

    const labConfirmed = dto.labConfirmed ?? true;
    if (
      labConfirmed &&
      dto.labMetabisulfite === undefined &&
      dto.labWssvResult === undefined &&
      !dto.labReportRef
    ) {
      throw new BadRequestException(
        'At least one laboratory result or report reference is required.',
      );
    }

    const updated = await tx.inspection.update({
      where: { id },
      data: {
        labConfirmed,
        labMetabisulfite: dto.labMetabisulfite,
        labWssvResult: dto.labWssvResult,
        labReportRef: dto.labReportRef,
        labConfirmedAt: labConfirmed ? new Date() : null,
      },
    });
    await tx.report.updateMany({
      where: { lotId: inspection.lotId, supersededAt: null },
      data: { supersededAt: new Date() },
    });

    const marketStatuses =
      await this.semaphoreService.recalculateForInspectionInTransaction(id, tx);

    return {
      ...updated,
      marketStatuses,
    };
  }

  private async findByClientRequestId(
    clientRequestId: string,
    dto: CreateInspectionDto,
    requestUser: AuthenticatedUser,
  ) {
    const existing = await this.prisma.inspection.findUnique({
      where: { clientRequestId },
      include: { photo: true, lot: true },
    });
    if (!existing) {
      return null;
    }

    this.assertCanAccessCompany(existing.lot.companyId, requestUser);
    if (
      existing.lotId !== dto.lotId ||
      existing.photoId !== dto.photoId ||
      existing.conductedById !== requestUser.sub
    ) {
      throw new ConflictException(
        'Client request ID is already associated with another inspection.',
      );
    }

    const marketStatuses = await this.prisma.lotMarketStatus.findMany({
      where: { lotId: existing.lotId },
      orderBy: { market: 'asc' },
    });
    return { ...existing, marketStatuses };
  }

  private validateSource(dto: CreateInspectionDto) {
    const source = dto.source ?? ResultSource.MANUAL;
    if (
      source === ResultSource.MANUAL &&
      (dto.wssvModelVersion || dto.metabisulfiteModelVersion)
    ) {
      throw new BadRequestException(
        'Manual results cannot declare a model version.',
      );
    }

    if (source === ResultSource.MANUAL) {
      return;
    }

    const hasWssvResult =
      dto.wssvDetected !== undefined ||
      dto.wssvConfidence !== undefined ||
      dto.wssvLesionCount !== undefined;
    const hasMetabisulfiteResult =
      dto.metabisulfiteEstimated !== undefined ||
      dto.metabisulfiteMin !== undefined ||
      dto.metabisulfiteMax !== undefined;

    if (hasWssvResult && !dto.wssvModelVersion) {
      throw new BadRequestException('WSSV model version is required.');
    }
    if (hasMetabisulfiteResult && !dto.metabisulfiteModelVersion) {
      throw new BadRequestException('Metabisulfite model version is required.');
    }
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

function isUniqueConstraintError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
