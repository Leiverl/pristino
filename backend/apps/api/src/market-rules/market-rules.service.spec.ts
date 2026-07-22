import { BadRequestException } from '@nestjs/common';
import {
  Market,
  RegulatoryApprovalStatus,
  RegulatoryReviewDecision,
  type MarketRule,
} from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { PrismaService } from '../prisma/prisma.service';
import { REGULATORY_APPROVAL_ATTESTATION } from './dto/approve-market-rule.dto';
import { MarketRulesService } from './market-rules.service';
import { regulatoryApprovalExpiresAt } from './regulatory-approval';

describe('MarketRulesService regulatory approval', () => {
  const rule = {
    id: 'rule-usa',
    market: Market.USA,
    name: 'Estados Unidos (FDA)',
    maxMetabisulfitePpm: 10,
    wssvRequired: true,
    wssvTolerance: 'ZERO_TOLERANCE',
    notes: 'Conservative undeclared sulfite gate.',
    regulatoryVersion: 'FDA Seafood HACCP Guidance June 2022 Chapter 19',
    sourceUrl:
      'https://www.fda.gov/food/seafood-guidance-documents-regulatory-information/fish-and-fishery-products-hazards-and-controls',
    effectiveAt: new Date('2022-06-01T00:00:00.000Z'),
    approvalStatus: RegulatoryApprovalStatus.UNAPPROVED,
    approvedAt: null,
    approvedById: null,
    approvalSnapshotHash: null,
    isActive: true,
    updatedBy: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
  } satisfies MarketRule;
  const user = {
    sub: 'admin-1',
    sid: 'session-1',
    email: 'admin@example.com',
    name: 'Admin',
    role: 'ADMIN',
    companyId: null,
  } as AuthenticatedUser;
  const upsert = jest.fn();
  const findUnique = jest.fn();
  const update = jest.fn();
  const findUniqueOrThrow = jest.fn();
  const createReview = jest.fn();
  const findStatuses = jest.fn();
  const updateStatuses = jest.fn();
  const updateReports = jest.fn();
  const transaction = jest.fn((callback: (tx: unknown) => unknown) =>
    callback({
      marketRule: { update, findUniqueOrThrow },
      marketRuleReview: { create: createReview },
      lotMarketStatus: { findMany: findStatuses, updateMany: updateStatuses },
      report: { updateMany: updateReports },
    }),
  );
  const service = new MarketRulesService({
    marketRule: { upsert, findUnique },
    $transaction: transaction,
  } as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    upsert.mockResolvedValue(rule);
    findUnique.mockResolvedValue(rule);
    update.mockResolvedValue({
      ...rule,
      approvalStatus: RegulatoryApprovalStatus.APPROVED,
    });
    findUniqueOrThrow.mockResolvedValue({
      ...rule,
      approvalStatus: RegulatoryApprovalStatus.APPROVED,
    });
    createReview.mockResolvedValue({ id: 'review-1' });
    findStatuses.mockResolvedValue([]);
    updateStatuses.mockResolvedValue({ count: 0 });
  });

  it('records an immutable approval snapshot with a SHA-256 hash', async () => {
    await service.approve(
      Market.USA,
      {
        sourceUrls: [rule.sourceUrl],
        rationale:
          'FDA source and conservative unlabeled-product scope reviewed.',
        attestation: REGULATORY_APPROVAL_ATTESTATION,
      },
      user,
    );

    const updateCalls = update.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >;
    const reviewCalls = createReview.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(updateCalls[0]?.[0].data).toMatchObject({
      approvalStatus: RegulatoryApprovalStatus.APPROVED,
      approvedById: user.sub,
    });
    expect(updateCalls[0]?.[0].data.approvalSnapshotHash).toEqual(
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    expect(reviewCalls[0]?.[0].data).toMatchObject({
      decision: RegulatoryReviewDecision.APPROVED,
      reviewerId: user.sub,
    });
    expect(reviewCalls[0]?.[0].data.snapshotHash).toEqual(
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
  });

  it('rejects sources outside the market authority allowlist', async () => {
    await expect(
      service.approve(
        Market.USA,
        {
          sourceUrls: [rule.sourceUrl, 'https://example.com/not-authoritative'],
          rationale: 'A source outside the authority allowlist was supplied.',
          attestation: REGULATORY_APPROVAL_ATTESTATION,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('records a one-year review expiry in the immutable approval snapshot', async () => {
    await service.approve(
      Market.USA,
      {
        sourceUrls: [rule.sourceUrl],
        rationale: 'FDA source and conservative unlabeled-product scope reviewed.',
        attestation: REGULATORY_APPROVAL_ATTESTATION,
      },
      user,
    );

    const reviewCalls = createReview.mock.calls as unknown as Array<
      [{ data: { reviewedAt: Date; snapshot: { reviewExpiresAt: string } } }]
    >;
    const review = reviewCalls[0]?.[0].data;
    expect(review?.snapshot.reviewExpiresAt).toEqual(
      regulatoryApprovalExpiresAt(review!.reviewedAt).toISOString(),
    );
  });
});
