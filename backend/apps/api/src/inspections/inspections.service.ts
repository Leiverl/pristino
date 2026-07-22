import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InspectionStatus,
  LabResultSource,
  Prisma,
  ResultSource,
  Role,
} from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { SemaphoreService } from '../semaphore/semaphore.service';
import { CreateInspectionDto } from './dto/create-inspection.dto';
import { ListInspectionsQueryDto } from './dto/list-inspections-query.dto';
import { UpdateLabConfirmationDto } from './dto/update-lab-confirmation.dto';

type LaboratoryResultUpdate = {
  labConfirmed?: boolean;
  labMetabisulfite?: number | null;
  labWssvResult?: boolean | null;
  labReportRef?: string | null;
};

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
        return this.recalculateIdempotentInspection(existing);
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
          return this.recalculateIdempotentInspection(existing);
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
        laboratoryEvidence: {
          include: { analyses: { orderBy: { analyte: 'asc' } } },
        },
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
        laboratoryEvidence: {
          include: { analyses: { orderBy: { analyte: 'asc' } } },
        },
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
        laboratoryEvidence: {
          include: { analyses: { orderBy: { analyte: 'asc' } } },
        },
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

    return this.applyLabResult(id, dto, requestUser.sub);
  }

  async applyLabResult(
    id: string,
    dto: UpdateLabConfirmationDto,
    verifiedById: string,
  ) {
    return this.prisma.$transaction((tx) =>
      this.applyLabResultInTransaction(id, dto, tx, {
        source: LabResultSource.UNVERIFIED_MANUAL,
        verifiedById,
      }),
    );
  }

  async applyLabResultInTransaction(
    id: string,
    dto: LaboratoryResultUpdate,
    tx: Prisma.TransactionClient,
    context: {
      source: LabResultSource;
      preventOverwrite?: boolean;
      deferSemaphoreRecalculation?: boolean;
      webhookEventId?: string;
      verifiedById?: string;
    },
  ) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "Inspection"
      WHERE "id" = ${id}
      FOR UPDATE
    `;
    const inspection = await tx.inspection.findUnique({ where: { id } });
    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    if (
      context.preventOverwrite &&
      inspection.labConfirmed &&
      inspection.labResultSource === LabResultSource.SIGNED_WEBHOOK
    ) {
      throw new ConflictException(
        'This inspection already has a confirmed laboratory result.',
      );
    }

    if (
      inspection.labConfirmed &&
      inspection.labResultSource === LabResultSource.SIGNED_WEBHOOK
    ) {
      throw new ConflictException(
        'Signed laboratory evidence cannot be replaced through manual entry.',
      );
    }

    const labConfirmed = dto.labConfirmed ?? true;
    if (
      labConfirmed &&
      ((context.source === LabResultSource.SIGNED_WEBHOOK &&
        !context.webhookEventId) ||
        (context.source === LabResultSource.UNVERIFIED_MANUAL &&
          !context.verifiedById))
    ) {
      throw new BadRequestException(
        'Confirmed laboratory results require server-controlled provenance.',
      );
    }
    if (
      labConfirmed &&
      dto.labMetabisulfite == null &&
      dto.labWssvResult == null &&
      !dto.labReportRef
    ) {
      throw new BadRequestException(
        'At least one laboratory result or report reference is required.',
      );
    }

    // The database validates signed evidence against its own clock. Use a
    // small safety margin so independently hosted API and database clocks do
    // not reject an otherwise valid immutable laboratory result.
    const labConfirmedAt = labConfirmed
      ? context.source === LabResultSource.SIGNED_WEBHOOK
        ? new Date(Date.now() - 5_000)
        : new Date()
      : null;

    const updated = await tx.inspection.update({
      where: { id },
      data: {
        labConfirmed,
        labMetabisulfite: dto.labMetabisulfite,
        labWssvResult: dto.labWssvResult,
        labReportRef: dto.labReportRef,
        labConfirmedAt,
        labResultSource: labConfirmed ? context.source : null,
        labWebhookEventId:
          labConfirmed && context.source === LabResultSource.SIGNED_WEBHOOK
            ? context.webhookEventId
            : null,
        labVerifiedById:
          labConfirmed && context.source === LabResultSource.UNVERIFIED_MANUAL
            ? context.verifiedById
            : null,
      },
    });
    await tx.report.updateMany({
      where: { lotId: inspection.lotId, supersededAt: null },
      data: { supersededAt: new Date() },
    });

    const marketStatuses = context.deferSemaphoreRecalculation
      ? undefined
      : await this.semaphoreService.recalculateForInspectionInTransaction(
          id,
          tx,
        );

    return {
      ...updated,
      marketStatuses,
    };
  }

  async recalculateSemaphoreInTransaction(
    inspectionId: string,
    tx: Prisma.TransactionClient,
  ) {
    return this.semaphoreService.recalculateForInspectionInTransaction(
      inspectionId,
      tx,
    );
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
      existing.conductedById !== requestUser.sub ||
      existing.status !== (dto.status ?? InspectionStatus.COMPLETED) ||
      existing.source !== (dto.source ?? ResultSource.MANUAL) ||
      existing.wssvDetected !== (dto.wssvDetected ?? null) ||
      existing.wssvConfidence !== (dto.wssvConfidence ?? null) ||
      existing.wssvLesionCount !== (dto.wssvLesionCount ?? null) ||
      existing.wssvModelVersion !== (dto.wssvModelVersion ?? null) ||
      existing.metabisulfiteEstimated !==
        (dto.metabisulfiteEstimated ?? null) ||
      existing.metabisulfiteMin !== (dto.metabisulfiteMin ?? null) ||
      existing.metabisulfiteMax !== (dto.metabisulfiteMax ?? null) ||
      existing.metabisulfiteModelVersion !==
        (dto.metabisulfiteModelVersion ?? null)
    ) {
      throw new ConflictException(
        'Client request ID is already associated with a different inspection payload.',
      );
    }

    return existing;
  }

  private async recalculateIdempotentInspection<T extends { id: string }>(
    inspection: T,
  ) {
    const marketStatuses = await this.semaphoreService.recalculateForInspection(
      inspection.id,
    );
    return { ...inspection, marketStatuses };
  }

  private validateSource(dto: CreateInspectionDto) {
    if (
      dto.metabisulfiteMin !== undefined &&
      dto.metabisulfiteMax !== undefined &&
      dto.metabisulfiteMin > dto.metabisulfiteMax
    ) {
      throw new BadRequestException(
        'Metabisulfite minimum cannot exceed maximum.',
      );
    }
    if (
      dto.metabisulfiteEstimated !== undefined &&
      ((dto.metabisulfiteMin !== undefined &&
        dto.metabisulfiteEstimated < dto.metabisulfiteMin) ||
        (dto.metabisulfiteMax !== undefined &&
          dto.metabisulfiteEstimated > dto.metabisulfiteMax))
    ) {
      throw new BadRequestException(
        'Metabisulfite estimate must be inside the declared range.',
      );
    }

    const source = dto.source ?? ResultSource.MANUAL;
    if (source === ResultSource.MODEL_VALIDATED) {
      throw new BadRequestException(
        'Validated model provenance can only be assigned by a trusted server-side inference pipeline.',
      );
    }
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

    if (dto.wssvModelVersion && !hasWssvResult) {
      throw new BadRequestException(
        'WSSV model version requires a WSSV result.',
      );
    }
    if (dto.metabisulfiteModelVersion && !hasMetabisulfiteResult) {
      throw new BadRequestException(
        'Metabisulfite model version requires a metabisulfite result.',
      );
    }
    if (!dto.wssvModelVersion && !dto.metabisulfiteModelVersion) {
      throw new BadRequestException(
        'At least one model version is required for model provenance.',
      );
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
