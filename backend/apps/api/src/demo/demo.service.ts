import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { LaboratoryEnvironment } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { DEMO_RESET_CONFIRMATION } from './dto/reset-demo.dto';

const DEMO_COMPANY_TAX_ID = 'DEMO-PRISTINO-001';

@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async reset(confirmation: string) {
    if (confirmation !== DEMO_RESET_CONFIRMATION) {
      throw new BadRequestException('Invalid demo reset confirmation.');
    }

    const lots = await this.prisma.lot.findMany({
      where: {
        company: { taxId: DEMO_COMPANY_TAX_ID },
      },
      include: {
        photos: { select: { filePath: true, thumbnailPath: true } },
        reports: {
          select: { reportUrl: true, blockchainAnchorId: true },
        },
        inspections: {
          select: {
            laboratoryEvidence: {
              select: { id: true, environment: true, webhookEventId: true },
            },
          },
        },
      },
    });

    this.assertOnlySandboxEvidence(lots);

    const lotIds = lots.map((lot) => lot.id);
    const anchorIds = lots.flatMap((lot) =>
      lot.reports.flatMap((report) =>
        report.blockchainAnchorId ? [report.blockchainAnchorId] : [],
      ),
    );
    const webhookEventIds = lots.flatMap((lot) =>
      lot.inspections.flatMap((inspection) =>
        inspection.laboratoryEvidence
          ? [inspection.laboratoryEvidence.webhookEventId]
          : [],
      ),
    );
    const laboratoryEvidenceIds = lots.flatMap((lot) =>
      lot.inspections.flatMap((inspection) =>
        inspection.laboratoryEvidence
          ? [inspection.laboratoryEvidence.id]
          : [],
      ),
    );
    const objectKeys = new Set(
      lots.flatMap((lot) => [
        ...lot.photos.flatMap((photo) =>
          [photo.filePath, photo.thumbnailPath].filter((key): key is string =>
            Boolean(key),
          ),
        ),
        ...lot.reports.flatMap((report) =>
          report.reportUrl ? [report.reportUrl] : [],
        ),
      ]),
    );

    const deleted = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('pristino.demo_reset', 'enabled', true)`;

      const marketStatuses = await tx.lotMarketStatus.deleteMany({
        where: { lotId: { in: lotIds } },
      });
      const healthRecords = await tx.workerHealthRecord.deleteMany({
        where: { lotId: { in: lotIds } },
      });
      const reports = await tx.report.deleteMany({
        where: { lotId: { in: lotIds } },
      });
      const anchors = await tx.blockchainAnchor.deleteMany({
        where: { id: { in: anchorIds }, reports: { none: {} } },
      });
      const laboratoryAnalyses = await tx.laboratoryAnalysis.deleteMany({
        where: { evidenceId: { in: laboratoryEvidenceIds } },
      });
      const laboratoryEvidence = await tx.laboratoryEvidence.deleteMany({
        where: { id: { in: laboratoryEvidenceIds } },
      });
      const inspections = await tx.inspection.deleteMany({
        where: { lotId: { in: lotIds } },
      });
      const photos = await tx.photo.deleteMany({
        where: { lotId: { in: lotIds } },
      });
      const deletedLots = await tx.lot.deleteMany({
        where: { id: { in: lotIds } },
      });
      const webhookEvents = await tx.webhookEvent.deleteMany({
        where: { id: { in: webhookEventIds } },
      });

      return {
        lots: deletedLots.count,
        photos: photos.count,
        inspections: inspections.count,
        healthRecords: healthRecords.count,
        marketStatuses: marketStatuses.count,
        reports: reports.count,
        anchors: anchors.count,
        laboratoryAnalyses: laboratoryAnalyses.count,
        laboratoryEvidence: laboratoryEvidence.count,
        webhookEvents: webhookEvents.count,
      };
    });

    const storageCleanupFailures = await this.removeStoredObjects(objectKeys);
    return {
      scope: {
        companyTaxId: DEMO_COMPANY_TAX_ID,
        operationalRecords: 'ALL_LOTS',
      },
      deleted,
      storedObjects: {
        requested: objectKeys.size,
        removed: objectKeys.size - storageCleanupFailures,
        failures: storageCleanupFailures,
      },
    };
  }

  private assertOnlySandboxEvidence(
    lots: Array<{
      inspections: Array<{
        laboratoryEvidence: { environment: LaboratoryEnvironment } | null;
      }>;
    }>,
  ) {
    const hasProductionEvidence = lots.some((lot) =>
      lot.inspections.some(
        (inspection) =>
          inspection.laboratoryEvidence?.environment ===
          LaboratoryEnvironment.PRODUCTION,
      ),
    );
    if (hasProductionEvidence) {
      throw new ConflictException(
        'Demo reset refused because a demo lot contains production laboratory evidence.',
      );
    }
  }

  private async removeStoredObjects(objectKeys: Set<string>) {
    const results = await Promise.allSettled(
      [...objectKeys].map((key) => this.storage.remove(key)),
    );
    const failures = results.filter(
      (result) => result.status === 'rejected',
    ).length;
    if (failures > 0) {
      this.logger.warn(
        `${failures} demo storage object(s) could not be removed after the database reset.`,
      );
    }
    return failures;
  }
}
