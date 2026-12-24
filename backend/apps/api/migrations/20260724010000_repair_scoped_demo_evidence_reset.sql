-- Permit the confirmed administrative demo reset to delete immutable sandbox
-- evidence only when it belongs to the dedicated demo company. Production
-- evidence remains immutable regardless of the transaction flag.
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

CREATE OR REPLACE FUNCTION prevent_laboratory_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  scoped_demo_reset BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('pristino.demo_reset', true) = 'enabled'
  THEN
    IF TG_TABLE_NAME = 'LaboratoryEvidence' THEN
      SELECT EXISTS (
        SELECT 1
        FROM "Inspection" inspection
        JOIN "Lot" lot ON lot."id" = inspection."lotId"
        JOIN "Company" company ON company."id" = lot."companyId"
        WHERE inspection."id" = OLD."inspectionId"
          AND company."taxId" = 'DEMO-PRISTINO-001'
          AND OLD."environment" = 'SANDBOX'
      )
      INTO scoped_demo_reset;
    ELSIF TG_TABLE_NAME = 'LaboratoryAnalysis' THEN
      SELECT EXISTS (
        SELECT 1
        FROM "LaboratoryEvidence" evidence
        JOIN "Inspection" inspection
          ON inspection."id" = evidence."inspectionId"
        JOIN "Lot" lot ON lot."id" = inspection."lotId"
        JOIN "Company" company ON company."id" = lot."companyId"
        WHERE evidence."id" = OLD."evidenceId"
          AND evidence."environment" = 'SANDBOX'
          AND company."taxId" = 'DEMO-PRISTINO-001'
      )
      INTO scoped_demo_reset;
    END IF;

    IF scoped_demo_reset THEN
      RETURN OLD;
    END IF;
  END IF;

  IF TG_OP = 'DELETE'
    AND pg_trigger_depth() > 1
  THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Immutable laboratory evidence cannot be modified';
END;
$$;
