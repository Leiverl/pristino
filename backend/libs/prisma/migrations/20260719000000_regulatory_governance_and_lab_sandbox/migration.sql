CREATE TYPE "LaboratoryEnvironment" AS ENUM ('PRODUCTION', 'SANDBOX');
CREATE TYPE "RegulatoryReviewDecision" AS ENUM (
  'APPROVED',
  'REVOKED',
  'INVALIDATED'
);

ALTER TABLE "LaboratoryEvidence"
  ADD COLUMN "environment" "LaboratoryEnvironment" NOT NULL
    DEFAULT 'PRODUCTION';

ALTER TABLE "MarketRule"
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedById" TEXT,
  ADD COLUMN "approvalSnapshotHash" TEXT;

UPDATE "MarketRule"
SET
  "approvalStatus" = 'UNAPPROVED',
  "approvedAt" = NULL,
  "approvedById" = NULL,
  "approvalSnapshotHash" = NULL;

ALTER TABLE "MarketRule"
  DROP CONSTRAINT "MarketRule_approved_metadata_check",
  ADD CONSTRAINT "MarketRule_approval_consistency_check" CHECK (
    (
      "approvalStatus" = 'APPROVED'
      AND NULLIF(BTRIM("regulatoryVersion"), '') IS NOT NULL
      AND "regulatoryVersion" <> 'UNVERIFIED_DEFAULT'
      AND NULLIF(BTRIM("sourceUrl"), '') IS NOT NULL
      AND "effectiveAt" IS NOT NULL
      AND "approvedAt" IS NOT NULL
      AND "approvedById" IS NOT NULL
      AND "approvalSnapshotHash" ~ '^[0-9a-f]{64}$'
    )
    OR (
      "approvalStatus" = 'UNAPPROVED'
      AND "approvedAt" IS NULL
      AND "approvedById" IS NULL
      AND "approvalSnapshotHash" IS NULL
    )
  );

CREATE TABLE "MarketRuleReview" (
  "id" TEXT NOT NULL,
  "marketRuleId" TEXT NOT NULL,
  "decision" "RegulatoryReviewDecision" NOT NULL,
  "snapshotHash" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "rationale" TEXT NOT NULL,
  "reviewerId" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MarketRuleReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketRuleReview_snapshot_hash_check"
    CHECK ("snapshotHash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "MarketRuleReview_rationale_check"
    CHECK (LENGTH(BTRIM("rationale")) >= 20)
);

CREATE INDEX "MarketRule_approvedById_idx" ON "MarketRule"("approvedById");
CREATE INDEX "MarketRuleReview_marketRuleId_reviewedAt_idx"
  ON "MarketRuleReview"("marketRuleId", "reviewedAt");
CREATE INDEX "MarketRuleReview_reviewerId_idx"
  ON "MarketRuleReview"("reviewerId");

ALTER TABLE "MarketRule"
  ADD CONSTRAINT "MarketRule_approvedById_fkey"
  FOREIGN KEY ("approvedById") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MarketRuleReview"
  ADD CONSTRAINT "MarketRuleReview_marketRuleId_fkey"
  FOREIGN KEY ("marketRuleId") REFERENCES "MarketRule"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "MarketRuleReview_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION invalidate_market_rule_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."market" IS DISTINCT FROM NEW."market"
    OR OLD."name" IS DISTINCT FROM NEW."name"
    OR OLD."maxMetabisulfitePpm" IS DISTINCT FROM NEW."maxMetabisulfitePpm"
    OR OLD."wssvRequired" IS DISTINCT FROM NEW."wssvRequired"
    OR OLD."wssvTolerance" IS DISTINCT FROM NEW."wssvTolerance"
    OR OLD."notes" IS DISTINCT FROM NEW."notes"
    OR OLD."regulatoryVersion" IS DISTINCT FROM NEW."regulatoryVersion"
    OR OLD."sourceUrl" IS DISTINCT FROM NEW."sourceUrl"
    OR OLD."effectiveAt" IS DISTINCT FROM NEW."effectiveAt"
    OR OLD."isActive" IS DISTINCT FROM NEW."isActive"
  THEN
    NEW."approvalStatus" := 'UNAPPROVED';
    NEW."approvedAt" := NULL;
    NEW."approvedById" := NULL;
    NEW."approvalSnapshotHash" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION prevent_market_rule_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Regulatory review records are immutable';
END;
$$;

CREATE TRIGGER "MarketRuleReview_immutable"
BEFORE UPDATE OR DELETE ON "MarketRuleReview"
FOR EACH ROW
EXECUTE FUNCTION prevent_market_rule_review_mutation();

CREATE FUNCTION enforce_market_rule_approval_review()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."approvalStatus" = 'APPROVED' AND NOT EXISTS (
    SELECT 1
    FROM "MarketRuleReview" review
    WHERE review."marketRuleId" = NEW."id"
      AND review."decision" = 'APPROVED'
      AND review."snapshotHash" = NEW."approvalSnapshotHash"
      AND review."reviewerId" = NEW."approvedById"
      AND review."reviewedAt" = NEW."approvedAt"
  ) THEN
    RAISE EXCEPTION 'Approved market rules require a matching immutable review';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER "MarketRule_require_approval_review"
AFTER INSERT OR UPDATE ON "MarketRule"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_market_rule_approval_review();

-- Populate only untouched defaults. Existing reviewed configuration remains
-- unmodified and still requires an explicit administrator approval.
UPDATE "MarketRule"
SET
  "maxMetabisulfitePpm" = 100,
  "regulatoryVersion" = 'GB 2760-2024, categories 09.01 and 09.02',
  "sourceUrl" = 'https://www.nhc.gov.cn/sps/c100088/202403/bda120e678df4a49a8beb90852559d7c.shtml',
  "effectiveAt" = TIMESTAMP '2025-02-08 00:00:00',
  "notes" = '100 mg/kg as SO2 for applicable seawater shrimp categories. WSSV is a conservative Pristino biosecurity gate, not a universal food-import maximum.'
WHERE "market" = 'CHINA'
  AND "regulatoryVersion" = 'UNVERIFIED_DEFAULT';

UPDATE "MarketRule"
SET
  "maxMetabisulfitePpm" = 150,
  "regulatoryVersion" = 'Regulation (EC) No 1333/2008, Annex II, category 09.1.2, consolidated 2024-12-16',
  "sourceUrl" = 'https://eur-lex.europa.eu/eli/reg/2008/1333/2024-12-16/spa',
  "effectiveAt" = TIMESTAMP '2024-12-16 00:00:00',
  "notes" = 'Conservative 150 mg/kg SO2 gate. EU limits increase to 200 or 300 mg/kg for specified shrimp counts; Pristino applies the strictest tier until count per kg is modeled. WSSV is an internal biosecurity gate.'
WHERE "market" = 'EU'
  AND "regulatoryVersion" = 'UNVERIFIED_DEFAULT';

UPDATE "MarketRule"
SET
  "maxMetabisulfitePpm" = 10,
  "regulatoryVersion" = 'FDA Fish and Fishery Products Hazards and Controls Guidance, June 2022, Chapter 19',
  "sourceUrl" = 'https://www.fda.gov/food/seafood-guidance-documents-regulatory-information/fish-and-fishery-products-hazards-and-controls',
  "effectiveAt" = TIMESTAMP '2022-06-01 00:00:00',
  "notes" = 'Conservative gate for undeclared sulfiting agents: below 10 ppm. This is not represented as a universal FDA maximum for correctly labeled shrimp. WSSV is an internal biosecurity gate.'
WHERE "market" = 'USA'
  AND "regulatoryVersion" = 'UNVERIFIED_DEFAULT';

UPDATE "MarketRule"
SET
  "maxMetabisulfitePpm" = 100,
  "regulatoryVersion" = 'MHLW Notification No. 370 use standard for shrimp, current JSSFA framework',
  "sourceUrl" = 'https://www.mhlw.go.jp/web/t_doc?dataId=00ta5579&dataType=1&pageNo=1',
  "effectiveAt" = TIMESTAMP '1973-05-24 00:00:00',
  "notes" = 'Residual sulfur dioxide must remain below 0.10 g/kg in the peeled portion. WSSV is a conservative Pristino biosecurity gate, not a universal food-import maximum.'
WHERE "market" = 'JAPAN'
  AND "regulatoryVersion" = 'UNVERIFIED_DEFAULT';
