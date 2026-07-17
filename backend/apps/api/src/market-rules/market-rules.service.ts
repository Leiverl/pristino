import { Injectable, NotFoundException } from '@nestjs/common';
import { Market, TrafficLight } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateMarketRuleDto } from './dto/update-market-rule.dto';

const DEFAULT_MARKET_RULES = [
  {
    market: Market.CHINA,
    name: 'China (GACC)',
    maxMetabisulfitePpm: 100,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    notes: 'Mercado de mayor sensibilidad por crisis regulatoria 2026.',
  },
  {
    market: Market.EU,
    name: 'Union Europea',
    maxMetabisulfitePpm: 150,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    notes: 'Control sanitario y trazabilidad estricta.',
  },
  {
    market: Market.USA,
    name: 'Estados Unidos (FDA)',
    maxMetabisulfitePpm: 100,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    notes: 'Cumplimiento enfocado en HACCP y trazabilidad.',
  },
  {
    market: Market.JAPAN,
    name: 'Japon',
    maxMetabisulfitePpm: 100,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    notes: 'Alta exigencia de inocuidad y consistencia documental.',
  },
];

@Injectable()
export class MarketRulesService {
  private defaultsEnsured = false;

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    await this.ensureDefaults();

    return this.prisma.marketRule.findMany({
      orderBy: { market: 'asc' },
    });
  }

  async findOne(market: Market) {
    await this.ensureDefaults();

    const rule = await this.prisma.marketRule.findUnique({ where: { market } });
    if (!rule) {
      throw new NotFoundException('Market rule not found.');
    }

    return rule;
  }

  async update(
    market: Market,
    dto: UpdateMarketRuleDto,
    requestUser: AuthenticatedUser,
  ) {
    await this.ensureDefaults();
    await this.findOne(market);

    return this.prisma.$transaction(async (tx) => {
      const rule = await tx.marketRule.update({
        where: { market },
        data: {
          name: dto.name,
          maxMetabisulfitePpm: dto.maxMetabisulfitePpm,
          wssvRequired: dto.wssvRequired,
          wssvTolerance: dto.wssvTolerance,
          notes: dto.notes,
          regulatoryVersion: dto.regulatoryVersion,
          sourceUrl: dto.sourceUrl,
          effectiveAt:
            dto.effectiveAt === null
              ? null
              : dto.effectiveAt
                ? new Date(dto.effectiveAt)
                : undefined,
          isActive: dto.isActive,
          updatedBy: requestUser.sub,
        },
      });
      const affectedStatuses = await tx.lotMarketStatus.findMany({
        where: { market },
        select: { lotId: true },
      });
      const affectedLotIds = [
        ...new Set(affectedStatuses.map((status) => status.lotId)),
      ];
      await tx.lotMarketStatus.updateMany({
        where: { market },
        data: {
          trafficLight: TrafficLight.YELLOW,
          reason: 'Market rule changed; inspection recalculation is required.',
          inspectionId: null,
        },
      });
      if (affectedLotIds.length) {
        await tx.report.updateMany({
          where: { lotId: { in: affectedLotIds }, supersededAt: null },
          data: { supersededAt: new Date() },
        });
      }
      return rule;
    });
  }

  private async ensureDefaults() {
    if (this.defaultsEnsured) {
      return;
    }

    for (const rule of DEFAULT_MARKET_RULES) {
      await this.prisma.marketRule.upsert({
        where: { market: rule.market },
        update: {},
        create: rule,
      });
    }

    this.defaultsEnsured = true;
  }
}
