import { RegulatoryApprovalStatus, type MarketRule } from '@prisma/client';

export const REGULATORY_REVIEW_VALIDITY_DAYS = 365;

export function regulatoryApprovalExpiresAt(approvedAt: Date) {
  return new Date(
    Date.UTC(
      approvedAt.getUTCFullYear(),
      approvedAt.getUTCMonth(),
      approvedAt.getUTCDate() + REGULATORY_REVIEW_VALIDITY_DAYS,
      approvedAt.getUTCHours(),
      approvedAt.getUTCMinutes(),
      approvedAt.getUTCSeconds(),
      approvedAt.getUTCMilliseconds(),
    ),
  );
}

export function hasCurrentRegulatoryApproval(
  rule: Pick<MarketRule, 'approvalStatus' | 'approvedAt'>,
  now = new Date(),
) {
  return (
    rule.approvalStatus === RegulatoryApprovalStatus.APPROVED &&
    rule.approvedAt != null &&
    regulatoryApprovalExpiresAt(rule.approvedAt).getTime() > now.getTime()
  );
}
