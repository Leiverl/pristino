-- Result provenance and idempotent mobile retries.
CREATE TYPE "ResultSource" AS ENUM ('MANUAL', 'MODEL_UNVALIDATED', 'MODEL_VALIDATED');

ALTER TABLE "Inspection"
  ADD COLUMN "clientRequestId" TEXT,
  ADD COLUMN "source" "ResultSource" NOT NULL DEFAULT 'MANUAL';

CREATE UNIQUE INDEX "Inspection_clientRequestId_key"
  ON "Inspection"("clientRequestId");

-- Regulatory metadata. Existing thresholds remain explicitly unverified.
ALTER TABLE "MarketRule"
  ADD COLUMN "regulatoryVersion" TEXT NOT NULL DEFAULT 'UNVERIFIED_DEFAULT',
  ADD COLUMN "sourceUrl" TEXT,
  ADD COLUMN "effectiveAt" TIMESTAMP(3);

-- Immutable report evidence and replacement tracking.
ALTER TABLE "Report"
  ADD COLUMN "pdfHash" TEXT,
  ADD COLUMN "snapshot" JSONB,
  ADD COLUMN "supersededAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Report_hash_key" ON "Report"("hash");

-- Public key required for independently verifiable PoESig signatures.
ALTER TABLE "BlockchainAnchor" ADD COLUMN "publicKey" TEXT;

-- Replay-resistant laboratory webhook audit log.
CREATE TABLE "WebhookEvent" (
  "id" TEXT NOT NULL,
  "nonce" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),

  CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebhookEvent_nonce_key" ON "WebhookEvent"("nonce");
CREATE INDEX "WebhookEvent_receivedAt_idx" ON "WebhookEvent"("receivedAt");
