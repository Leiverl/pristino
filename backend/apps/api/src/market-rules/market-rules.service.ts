import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Market,
  Prisma,
  RegulatoryApprovalStatus,
  RegulatoryReviewDecision,
  TrafficLight,
  type MarketRule,
} from '@prisma/client';
import { createHash } from 'crypto';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';
import { ApproveMarketRuleDto } from './dto/approve-market-rule.dto';
import { RevokeMarketRuleApprovalDto } from './dto/revoke-market-rule-approval.dto';
import { UpdateMarketRuleDto } from './dto/update-market-rule.dto';
import {
  regulatoryApprovalExpiresAt,
  REGULATORY_REVIEW_VALIDITY_DAYS,
} from './regulatory-approval';

const WSSV_POLICY_NOTE =
  'WSSV is a conservative Pristino biosecurity gate, not a universal food-import maximum.';

const DEFAULT_MARKET_RULES = [
  {
    market: Market.CHINA,
    name: 'China (GACC)',
    maxMetabisulfitePpm: 100,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    regulatoryVersion: 'GB 2760-2024, categories 09.01 and 09.02',
    sourceUrl:
      'https://www.nhc.gov.cn/sps/c100088/202403/bda120e678df4a49a8beb90852559d7c.shtml',
    effectiveAt: new Date('2025-02-08T00:00:00.000Z'),
    notes: `100 mg/kg as SO2 for applicable seawater shrimp categories. ${WSSV_POLICY_NOTE}`,
  },
  {
    market: Market.EU,
    name: 'Union Europea',
    maxMetabisulfitePpm: 150,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    regulatoryVersion:
      'Regulation (EC) No 1333/2008, Annex II, category 09.1.2, consolidated 2024-12-16',
    sourceUrl: 'https://eur-lex.europa.eu/eli/reg/2008/1333/2024-12-16/spa',
    effectiveAt: new Date('2024-12-16T00:00:00.000Z'),
    notes: `Conservative 150 mg/kg SO2 gate. EU limits increase to 200 or 300 mg/kg for specified shrimp counts; Pristino applies the strictest tier until count per kg is modeled. ${WSSV_POLICY_NOTE}`,
  },
  {
    market: Market.USA,
    name: 'Estados Unidos (FDA)',
    maxMetabisulfitePpm: 10,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    regulatoryVersion:
      'FDA Fish and Fishery Products Hazards and Controls Guidance, June 2022, Chapter 19',
    sourceUrl:
      'https://www.fda.gov/food/seafood-guidance-documents-regulatory-information/fish-and-fishery-products-hazards-and-controls',
    effectiveAt: new Date('2022-06-01T00:00:00.000Z'),
    notes: `Conservative gate for undeclared sulfiting agents: below 10 ppm. This is not represented as a universal FDA maximum for correctly labeled shrimp. ${WSSV_POLICY_NOTE}`,
  },
  {
    market: Market.JAPAN,
    name: 'Japon',
    maxMetabisulfitePpm: 100,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    regulatoryVersion:
      'MHLW Notification No. 370 use standard for shrimp, current JSSFA framework',
    sourceUrl:
      'https://www.mhlw.go.jp/web/t_doc?dataId=00ta5579&dataType=1&pageNo=1',
    effectiveAt: new Date('1973-05-24T00:00:00.000Z'),
    notes: `Residual sulfur dioxide must remain below 0.10 g/kg in the peeled portion. ${WSSV_POLICY_NOTE}`,
  },
] satisfies Prisma.MarketRuleCreateInput[];

const AUTHORITATIVE_HOSTS: Record<Market, string[]> = {
  [Market.CHINA]: ['nhc.gov.cn'],
  [Market.EU]: ['eur-lex.europa.eu'],
  [Market.USA]: ['fda.gov', 'ecfr.gov'],
  [Market.JAPAN]: ['mhlw.go.jp'],
};
const SHARED_EVIDENCE_HOSTS = ['woah.org'];

@Injectable()
export class MarketRulesService {
  private defaultsEnsured = false;

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    await this.ensureDefaults();
    return this.prisma.marketRule.findMany({
      include: {
        approvedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { market: 'asc' },
    });
  }

  async findOne(market: Market) {
    await this.ensureDefaults();
    const rule = await this.prisma.marketRule.findUnique({
      where: { market },
      include: {
        approvedBy: { select: { id: true, name: true, email: true } },
      },
    });
    if (!rule) throw new NotFoundException('Market rule not found.');
    return rule;
  }

  async findReviews(market: Market) {
    await this.ensureDefaults();
    const rule = await this.prisma.marketRule.findUnique({ where: { market } });
    if (!rule) throw new NotFoundException('Market rule not found.');
    return this.prisma.marketRuleReview.findMany({
      where: { marketRuleId: rule.id },
      include: { reviewer: { select: { id: true, name: true, email: true } } },
      orderBy: { reviewedAt: 'desc' },
    });
  }

  async update(
    market: Market,
    dto: UpdateMarketRuleDto,
    requestUser: AuthenticatedUser,
  ) {
    await this.ensureDefaults();
    const existing = await this.prisma.marketRule.findUnique({
      where: { market },
      include: {
        reviews: {
          where: { decision: RegulatoryReviewDecision.APPROVED },
          orderBy: { reviewedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!existing) throw new NotFoundException('Market rule not found.');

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

      if (
        existing.approvalStatus === RegulatoryApprovalStatus.APPROVED &&
        rule.approvalStatus === RegulatoryApprovalStatus.UNAPPROVED &&
        existing.approvalSnapshotHash
      ) {
        await tx.marketRuleReview.create({
          data: {
            marketRuleId: existing.id,
            decision: RegulatoryReviewDecision.INVALIDATED,
            snapshotHash: existing.approvalSnapshotHash,
            snapshot:
              existing.reviews[0]?.snapshot ??
              (buildRuleSnapshot(existing, [
                existing.sourceUrl ?? '',
              ]) as Prisma.InputJsonValue),
            rationale:
              'Approval invalidated automatically because an administrator changed regulatory rule content.',
            reviewerId: requestUser.sub,
          },
        });
      }

      await invalidateDerivedArtifacts(tx, market);
      return rule;
    });
  }

  async approve(
    market: Market,
    dto: ApproveMarketRuleDto,
    requestUser: AuthenticatedUser,
  ) {
    await this.ensureDefaults();
    const rule = await this.prisma.marketRule.findUnique({
      where: { market },
      include: {
        reviews: {
          where: { decision: RegulatoryReviewDecision.APPROVED },
          orderBy: { reviewedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!rule) throw new NotFoundException('Market rule not found.');
    if (rule.approvalStatus === RegulatoryApprovalStatus.APPROVED) {
      throw new ConflictException('Market rule is already approved.');
    }
    assertRuleCanBeApproved(rule);

    const sourceUrls = normalizeAndValidateSources(market, dto.sourceUrls);
    if (!sourceUrls.includes(rule.sourceUrl!)) {
      throw new BadRequestException(
        'Approval sources must include the primary source configured on the rule.',
      );
    }

    const approvedAt = new Date();
    const reviewExpiresAt = regulatoryApprovalExpiresAt(approvedAt);
    const snapshot = buildRuleSnapshot(rule, sourceUrls, reviewExpiresAt);
    const snapshotHash = sha256(JSON.stringify(snapshot));

    return this.prisma.$transaction(async (tx) => {
      await tx.marketRule.update({
        where: { market },
        data: {
          approvalStatus: RegulatoryApprovalStatus.APPROVED,
          approvedAt,
          approvedById: requestUser.sub,
          approvalSnapshotHash: snapshotHash,
          updatedBy: requestUser.sub,
        },
      });
      await tx.marketRuleReview.create({
        data: {
          marketRuleId: rule.id,
          decision: RegulatoryReviewDecision.APPROVED,
          snapshotHash,
          snapshot,
          rationale: dto.rationale.trim(),
          reviewerId: requestUser.sub,
          reviewedAt: approvedAt,
        },
      });
      await invalidateDerivedArtifacts(tx, market);
      return tx.marketRule.findUniqueOrThrow({
        where: { market },
        include: {
          approvedBy: { select: { id: true, name: true, email: true } },
        },
      });
    });
  }

  async revoke(
    market: Market,
    dto: RevokeMarketRuleApprovalDto,
    requestUser: AuthenticatedUser,
  ) {
    await this.ensureDefaults();
    const rule = await this.prisma.marketRule.findUnique({
      where: { market },
      include: {
        reviews: {
          where: { decision: RegulatoryReviewDecision.APPROVED },
          orderBy: { reviewedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!rule) throw new NotFoundException('Market rule not found.');
    if (
      rule.approvalStatus !== RegulatoryApprovalStatus.APPROVED ||
      !rule.approvalSnapshotHash
    ) {
      throw new ConflictException('Market rule is not approved.');
    }

    const approvalSnapshotHash = rule.approvalSnapshotHash;
    const approvalReview = rule.reviews[0];
    if (
      !approvalReview ||
      approvalReview.snapshotHash !== approvalSnapshotHash
    ) {
      throw new ConflictException(
        'Approved rule audit snapshot is unavailable.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.marketRule.update({
        where: { market },
        data: {
          approvalStatus: RegulatoryApprovalStatus.UNAPPROVED,
          approvedAt: null,
          approvedById: null,
          approvalSnapshotHash: null,
          updatedBy: requestUser.sub,
        },
      });
      await tx.marketRuleReview.create({
        data: {
          marketRuleId: rule.id,
          decision: RegulatoryReviewDecision.REVOKED,
          snapshotHash: approvalSnapshotHash,
          snapshot: approvalReview.snapshot as Prisma.InputJsonValue,
          rationale: dto.rationale.trim(),
          reviewerId: requestUser.sub,
        },
      });
      await invalidateDerivedArtifacts(tx, market);
      return tx.marketRule.findUniqueOrThrow({ where: { market } });
    });
  }

  private async ensureDefaults() {
    if (this.defaultsEnsured) return;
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

function assertRuleCanBeApproved(rule: MarketRule) {
  if (
    rule.regulatoryVersion === 'UNVERIFIED_DEFAULT' ||
    !rule.regulatoryVersion.trim() ||
    !rule.sourceUrl ||
    !rule.effectiveAt
  ) {
    throw new BadRequestException(
      'Regulatory version, primary source and effective date are required before approval.',
    );
  }
  if (rule.effectiveAt > new Date()) {
    throw new BadRequestException(
      'A market rule cannot be approved before its effective date.',
    );
  }
}

function normalizeAndValidateSources(market: Market, values: string[]) {
  const sources = [
    ...new Set(values.map((value) => new URL(value).toString())),
  ].sort();
  const allowedHosts = [
    ...AUTHORITATIVE_HOSTS[market],
    ...SHARED_EVIDENCE_HOSTS,
  ];
  for (const source of sources) {
    const url = new URL(source);
    const hostIsAllowed = allowedHosts.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    );
    if (url.protocol !== 'https:' || !hostIsAllowed) {
      throw new BadRequestException(
        `Source ${source} is not hosted by an approved authority for ${market}.`,
      );
    }
  }
  return sources;
}

function buildRuleSnapshot(
  rule: MarketRule,
  sourceUrls: string[],
  reviewExpiresAt = rule.approvedAt
    ? regulatoryApprovalExpiresAt(rule.approvedAt)
    : null,
) {
  return {
    market: rule.market,
    name: rule.name,
    maxMetabisulfitePpm: rule.maxMetabisulfitePpm,
    wssvRequired: rule.wssvRequired,
    wssvTolerance: rule.wssvTolerance,
    notes: rule.notes,
    regulatoryVersion: rule.regulatoryVersion,
    primarySourceUrl: rule.sourceUrl,
    sourceUrls: sourceUrls.filter(Boolean).sort(),
    effectiveAt: rule.effectiveAt?.toISOString() ?? null,
    reviewValidityDays: REGULATORY_REVIEW_VALIDITY_DAYS,
    reviewExpiresAt: reviewExpiresAt?.toISOString() ?? null,
    isActive: rule.isActive,
  };
}

async function invalidateDerivedArtifacts(
  tx: Prisma.TransactionClient,
  market: Market,
) {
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
      reason:
        'Market rule governance changed; inspection recalculation is required.',
      inspectionId: null,
    },
  });
  if (affectedLotIds.length) {
    await tx.report.updateMany({
      where: { lotId: { in: affectedLotIds }, supersededAt: null },
      data: { supersededAt: new Date() },
    });
  }
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
