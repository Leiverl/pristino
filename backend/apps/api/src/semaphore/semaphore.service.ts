import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  LabResultSource,
  LaboratoryAnalyte,
  LaboratoryConcentrationBasis,
  LaboratoryEnvironment,
  ResultSource,
  Role,
  TrafficLight,
  type MarketRule,
} from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { hasCurrentRegulatoryApproval } from '../market-rules/regulatory-approval';

type MarketStatusInput = {
  inspection: Prisma.InspectionGetPayload<{
    include: {
      laboratoryEvidence: {
        include: { analyses: true; webhookEvent: true };
      };
    };
  }>;
  rules: MarketRule[];
};

@Injectable()
export class SemaphoreService {
  constructor(private readonly prisma: PrismaService) {}

  async recalculateForInspection(inspectionId: string) {
    return this.prisma.$transaction((tx) =>
      this.recalculateForInspectionInTransaction(inspectionId, tx),
    );
  }

  async recalculateForInspectionInTransaction(
    inspectionId: string,
    tx: Prisma.TransactionClient,
  ) {
    const requestedInspection = await tx.inspection.findUnique({
      where: { id: inspectionId },
    });

    if (!requestedInspection) {
      throw new NotFoundException('Inspection not found.');
    }

    const inspection = await tx.inspection.findFirst({
      where: { lotId: requestedInspection.lotId },
      include: {
        laboratoryEvidence: {
          include: { analyses: true, webhookEvent: true },
        },
      },
      orderBy: [{ conductedAt: 'desc' }, { createdAt: 'desc' }],
    });

    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    const now = new Date();
    const rules = await tx.marketRule.findMany({
      where: {
        isActive: true,
        OR: [{ effectiveAt: null }, { effectiveAt: { lte: now } }],
      },
      orderBy: { market: 'asc' },
    });
    const statuses = this.calculateStatuses({ inspection, rules });
    const activeMarkets = rules.map((rule) => rule.market);

    await tx.lotMarketStatus.deleteMany({
      where: {
        lotId: inspection.lotId,
        ...(activeMarkets.length ? { market: { notIn: activeMarkets } } : {}),
      },
    });

    for (const status of statuses) {
      await tx.lotMarketStatus.upsert({
        where: {
          lotId_market: {
            lotId: inspection.lotId,
            market: status.market,
          },
        },
        update: {
          inspectionId: inspection.id,
          trafficLight: status.trafficLight,
          reason: status.reason,
        },
        create: {
          lotId: inspection.lotId,
          inspectionId: inspection.id,
          market: status.market,
          trafficLight: status.trafficLight,
          reason: status.reason,
        },
      });
    }

    return tx.lotMarketStatus.findMany({
      where: { lotId: inspection.lotId },
      orderBy: { market: 'asc' },
    });
  }

  async getStatusesForLot(lotId: string, requestUser: AuthenticatedUser) {
    const lot = await this.prisma.lot.findUnique({ where: { id: lotId } });
    if (!lot) {
      throw new NotFoundException('Lot not found.');
    }

    if (
      requestUser.role !== Role.ADMIN &&
      (!requestUser.companyId || requestUser.companyId !== lot.companyId)
    ) {
      throw new ForbiddenException(
        'You cannot access market statuses from another company.',
      );
    }

    return this.prisma.lotMarketStatus.findMany({
      where: { lotId },
      orderBy: { market: 'asc' },
    });
  }

  calculateStatuses({ inspection, rules }: MarketStatusInput) {
    const evidence = inspection.laboratoryEvidence;
    const signedEvidenceIsBound =
      inspection.labConfirmed === true &&
      inspection.labResultSource === LabResultSource.SIGNED_WEBHOOK &&
      inspection.labWebhookEventId !== null &&
      evidence !== null &&
      evidence.environment === LaboratoryEnvironment.PRODUCTION &&
      evidence.accreditationBody !== null &&
      evidence.accreditationNumber !== null &&
      evidence.webhookEventId === inspection.labWebhookEventId &&
      evidence.certificateRef === inspection.labReportRef &&
      evidence.webhookEvent.eventType === 'lab.result' &&
      evidence.webhookEvent.processedAt !== null;
    const wssvAnalysis = signedEvidenceIsBound
      ? evidence.analyses.find(
          (analysis) => analysis.analyte === LaboratoryAnalyte.WSSV,
        )
      : undefined;
    const metabisulfiteAnalysis = signedEvidenceIsBound
      ? evidence.analyses.find(
          (analysis) =>
            analysis.analyte === LaboratoryAnalyte.METABISULFITE &&
            analysis.concentrationBasis ===
              LaboratoryConcentrationBasis.EDIBLE_PORTION,
        )
      : undefined;
    const hasLabWssv =
      wssvAnalysis?.booleanResult !== null &&
      wssvAnalysis?.booleanResult !== undefined &&
      inspection.labWssvResult === wssvAnalysis.booleanResult;
    const hasLabMetabisulfite =
      metabisulfiteAnalysis?.numericResult !== null &&
      metabisulfiteAnalysis?.numericResult !== undefined &&
      inspection.labMetabisulfite === metabisulfiteAnalysis.numericResult;
    const effectiveWssv = hasLabWssv
      ? wssvAnalysis.booleanResult
      : inspection.wssvDetected;
    const effectiveMetabisulfite = hasLabMetabisulfite
      ? metabisulfiteAnalysis.numericResult
      : (inspection.metabisulfiteMax ?? inspection.metabisulfiteEstimated);
    const screeningIsValidated =
      inspection.source === ResultSource.MODEL_VALIDATED;
    const now = new Date();

    return rules.map((rule) => {
      const wssvSource = hasLabWssv ? 'laboratory' : 'screening';
      const metabisulfiteSource = hasLabMetabisulfite
        ? 'laboratory'
        : 'screening';

      if (rule.wssvRequired && effectiveWssv === true) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.RED,
          reason: `WSSV detected by ${wssvSource}.`,
        };
      }

      if (
        rule.maxMetabisulfitePpm !== null &&
        effectiveMetabisulfite !== null &&
        effectiveMetabisulfite > rule.maxMetabisulfitePpm
      ) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.RED,
          reason: `${capitalize(metabisulfiteSource)} metabisulfite ${effectiveMetabisulfite}ppm exceeds limit ${rule.maxMetabisulfitePpm}ppm.`,
        };
      }

      if (
        !hasCurrentRegulatoryApproval(rule, now) ||
        rule.regulatoryVersion === 'UNVERIFIED_DEFAULT' ||
        !rule.sourceUrl ||
        !rule.effectiveAt
      ) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.YELLOW,
          reason:
            'The configured market rule is unapproved, expired, or has not been verified against an authoritative source.',
        };
      }

      if (rule.wssvRequired && effectiveWssv === null) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.YELLOW,
          reason: 'WSSV evidence is missing.',
        };
      }

      if (
        rule.maxMetabisulfitePpm !== null &&
        effectiveMetabisulfite === null
      ) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.YELLOW,
          reason: 'Metabisulfite evidence is missing.',
        };
      }

      if (
        rule.maxMetabisulfitePpm !== null &&
        effectiveMetabisulfite !== null &&
        effectiveMetabisulfite >= rule.maxMetabisulfitePpm * 0.85
      ) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.YELLOW,
          reason: `${capitalize(metabisulfiteSource)} metabisulfite is close to the configured threshold.`,
        };
      }

      const wssvIsTrusted =
        !rule.wssvRequired || hasLabWssv || screeningIsValidated;
      const metabisulfiteIsTrusted =
        rule.maxMetabisulfitePpm === null ||
        hasLabMetabisulfite ||
        screeningIsValidated;

      if (!wssvIsTrusted || !metabisulfiteIsTrusted) {
        return {
          market: rule.market,
          trafficLight: TrafficLight.YELLOW,
          reason:
            'Available screening evidence is manual or from an unvalidated model; laboratory confirmation is required for certification.',
        };
      }

      return {
        market: rule.market,
        trafficLight: TrafficLight.GREEN,
        reason: `Validated evidence is within the configured ${rule.regulatoryVersion} threshold.`,
      };
    });
  }
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
