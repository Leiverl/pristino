CREATE TYPE "LabResultSource" AS ENUM ('UNVERIFIED_MANUAL', 'SIGNED_WEBHOOK');

ALTER TABLE "Inspection"
  ADD COLUMN "labResultSource" "LabResultSource",
  ADD COLUMN "labWebhookEventId" TEXT,
  ADD COLUMN "labVerifiedById" TEXT;

CREATE INDEX "Inspection_labWebhookEventId_idx"
  ON "Inspection"("labWebhookEventId");

CREATE FUNCTION prevent_report_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."lotId" IS DISTINCT FROM NEW."lotId"
    OR OLD."reportUrl" IS DISTINCT FROM NEW."reportUrl"
    OR OLD."qrData" IS DISTINCT FROM NEW."qrData"
    OR OLD."qrImageUrl" IS DISTINCT FROM NEW."qrImageUrl"
    OR OLD."hash" IS DISTINCT FROM NEW."hash"
    OR OLD."pdfHash" IS DISTINCT FROM NEW."pdfHash"
    OR OLD."snapshot" IS DISTINCT FROM NEW."snapshot"
    OR OLD."generatedById" IS DISTINCT FROM NEW."generatedById"
    OR OLD."generatedAt" IS DISTINCT FROM NEW."generatedAt"
  THEN
    RAISE EXCEPTION 'Immutable report evidence cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Report_immutable_evidence"
BEFORE UPDATE ON "Report"
FOR EACH ROW
EXECUTE FUNCTION prevent_report_evidence_mutation();

CREATE FUNCTION prevent_anchor_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."contentHash" IS DISTINCT FROM NEW."contentHash"
    OR OLD."method" IS DISTINCT FROM NEW."method"
    OR OLD."txHash" IS DISTINCT FROM NEW."txHash"
    OR OLD."txUrl" IS DISTINCT FROM NEW."txUrl"
    OR OLD."signature" IS DISTINCT FROM NEW."signature"
    OR OLD."signedData" IS DISTINCT FROM NEW."signedData"
    OR OLD."publicKey" IS DISTINCT FROM NEW."publicKey"
    OR OLD."anchoredAt" IS DISTINCT FROM NEW."anchoredAt"
  THEN
    RAISE EXCEPTION 'Immutable anchor evidence cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "BlockchainAnchor_immutable_evidence"
BEFORE UPDATE ON "BlockchainAnchor"
FOR EACH ROW
EXECUTE FUNCTION prevent_anchor_evidence_mutation();
