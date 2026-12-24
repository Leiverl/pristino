-- Allow the administrative reset to remove any sandbox-only operational lot
-- owned by the dedicated demo company. Production laboratory evidence remains
-- immutable even when the reset transaction flag is present.
CREATE OR REPLACE FUNCTION prevent_signed_inspection_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."labResultSource" = 'SIGNED_WEBHOOK' THEN
    IF TG_OP = 'DELETE' THEN
      IF current_setting('pristino.demo_reset', true) = 'enabled'
        AND EXISTS (
          SELECT 1
          FROM "Lot" lot
          JOIN "Company" company ON company."id" = lot."companyId"
          JOIN "LaboratoryEvidence" evidence
            ON evidence."inspectionId" = OLD."id"
          WHERE lot."id" = OLD."lotId"
            AND company."taxId" = 'DEMO-PRISTINO-001'
            AND evidence."environment" = 'SANDBOX'
        )
      THEN
        RETURN OLD;
      END IF;

      RAISE EXCEPTION 'Signed inspection evidence cannot be modified or deleted';
    END IF;

    IF OLD."clientRequestId" IS DISTINCT FROM NEW."clientRequestId"
      OR OLD."lotId" IS DISTINCT FROM NEW."lotId"
      OR OLD."photoId" IS DISTINCT FROM NEW."photoId"
      OR OLD."conductedById" IS DISTINCT FROM NEW."conductedById"
      OR OLD."conductedAt" IS DISTINCT FROM NEW."conductedAt"
      OR OLD."labConfirmed" IS DISTINCT FROM NEW."labConfirmed"
      OR OLD."labMetabisulfite" IS DISTINCT FROM NEW."labMetabisulfite"
      OR OLD."labWssvResult" IS DISTINCT FROM NEW."labWssvResult"
      OR OLD."labReportRef" IS DISTINCT FROM NEW."labReportRef"
      OR OLD."labConfirmedAt" IS DISTINCT FROM NEW."labConfirmedAt"
      OR OLD."labResultSource" IS DISTINCT FROM NEW."labResultSource"
      OR OLD."labWebhookEventId" IS DISTINCT FROM NEW."labWebhookEventId"
      OR OLD."labVerifiedById" IS DISTINCT FROM NEW."labVerifiedById"
    THEN
      RAISE EXCEPTION 'Signed inspection evidence cannot be modified or deleted';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
