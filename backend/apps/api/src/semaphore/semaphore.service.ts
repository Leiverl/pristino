import { Injectable, NotFoundException } from '@nestjs/common';
import { TrafficLight, type Inspection, type MarketRule } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type MarketStatusInput = {
  inspection: Inspection;
  rules: MarketRule[];
};

@Injectable()
export class SemaphoreService {
  constructor(private readonly prisma: PrismaService) {}

  async recalculateForInspection(inspectionId: string) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id: inspectionId },
    });

    if (!inspection) {
      throw new NotFoundException('Inspection not found.');
    }

    const rules = await this.prisma.marketRule.findMany({
      where: { isActive: true },
      orderBy: { market: 'asc' },
    });

    const statuses = this.calculateStatuses({ inspection, rules });

    await this.prisma.$transaction(async (tx) => {
      for (const status of statuses) {
        const existing = await tx.lotMarketStatus.findFirst({
          where: {
            lotId: inspection.lotId,
            market: status.market,
          },
        });

        if (existing) {
          await tx.lotMarketStatus.update({
            where: { id: existing.id },
            data: {
              inspectionId,
              trafficLight: status.trafficLight,
              reason: status.reason,
            },
          });
          continue;
        }

        await tx.lotMarketStatus.create({
          data: {
            lotId: inspection.lotId,
            inspectionId,
            market: status.market,
            trafficLight: status.trafficLight,
            reason: status.reason,
          },
        });
      }
    });

    return this.prisma.lotMarketStatus.findMany({
      where: { lotId: inspection.lotId },
      orderBy: { market: 'asc' },
    });
  }

  async getStatusesForLot(lotId: string) {
    return this.prisma.lotMarketStatus.findMany({
      where: { lotId },
      orderBy: { market: 'asc' },
    });
  }

  private calculateStatuses({ inspection, rules }: MarketStatusInput) {
    return rules.map((rule) => {
      const reasonParts: string[] = [];

      if (rule.wssvRequired && inspection.wssvDetected) {
        reasonParts.push('WSSV detected.');

        return {
          market: rule.market,
          trafficLight: TrafficLight.RED,
          reason: reasonParts.join(' '),
        };
      }

      if (
        inspection.metabisulfiteEstimated !== null &&
        inspection.metabisulfiteEstimated !== undefined &&
        rule.maxMetabisulfitePpm !== null
      ) {
        if (inspection.metabisulfiteEstimated > rule.maxMetabisulfitePpm) {
          reasonParts.push(
            `Estimated metabisulfite ${inspection.metabisulfiteEstimated}ppm exceeds limit ${rule.maxMetabisulfitePpm}ppm.`,
          );

          return {
            market: rule.market,
            trafficLight: TrafficLight.RED,
            reason: reasonParts.join(' '),
          };
        }

        if (
          inspection.metabisulfiteEstimated >=
          rule.maxMetabisulfitePpm * 0.85
        ) {
          reasonParts.push(
            'Metabisulfite estimated close to market threshold.',
          );

          return {
            market: rule.market,
            trafficLight: TrafficLight.YELLOW,
            reason: reasonParts.join(' '),
          };
        }

        reasonParts.push('Inspection within configured market threshold.');

        return {
          market: rule.market,
          trafficLight: TrafficLight.GREEN,
          reason: reasonParts.join(' '),
        };
      }

      reasonParts.push('Insufficient metabisulfite data.');

      return {
        market: rule.market,
        trafficLight: TrafficLight.YELLOW,
        reason: reasonParts.join(' '),
      };
    });
  }
}
