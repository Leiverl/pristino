CREATE TYPE "LaboratoryAnalyte" AS ENUM ('METABISULFITE', 'WSSV');
CREATE TYPE "LaboratorySamplePart" AS ENUM (
  'EDIBLE_MUSCLE',
  'TAIL',
  'HEAD',
  'CARAPACE',
  'WHOLE_SHRIMP',
  'GILL',
  'PLEOPOD',
  'MULTIPLE',
  'OTHER'
);
CREATE TYPE "LaboratoryMethodType" AS ENUM (
  'PCR',
  'QPCR',
  'HPLC',
  'SPECTROPHOTOMETRY',
  'TITRATION',
  'IODOMETRY',
  'OTHER'
);
CREATE TYPE "LaboratoryConcentrationUnit" AS ENUM ('MG_KG');
CREATE TYPE "LaboratoryConcentrationBasis" AS ENUM (
  'AS_RECEIVED',
  'EDIBLE_PORTION',
  'WHOLE_PRODUCT',
  'DRY_WEIGHT',
  'OTHER'
);

-- Approval is intentionally outside normal API DTOs. Existing and default
-- rules remain unapproved until a separate controlled review changes this.
CREATE TYPE "RegulatoryApprovalStatus" AS ENUM ('UNAPPROVED', 'APPROVED');

ALTER TABLE "MarketRule"
  ADD COLUMN "approvalStatus" "RegulatoryApprovalStatus" NOT NULL
    DEFAULT 'UNAPPROVED',
  ADD CONSTRAINT "MarketRule_approved_metadata_check" CHECK (
    "approvalStatus" <> 'APPROVED'
    OR (
      NULLIF(BTRIM("regulatoryVersion"), '') IS NOT NULL
      AND "regulatoryVersion" <> 'UNVERIFIED_DEFAULT'
      AND NULLIF(BTRIM("sourceUrl"), '') IS NOT NULL
      AND "effectiveAt" IS NOT NULL
    )
  );

CREATE FUNCTION invalidate_market_rule_approval()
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
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "MarketRule_invalidate_approval"
BEFORE UPDATE ON "MarketRule"
FOR EACH ROW
EXECUTE FUNCTION invalidate_market_rule_approval();

-- Results created before this migration cannot have a structured expediente.
-- Preserve their observations, but remove confirmation/provenance so they can
-- never be treated as signed analytical evidence.
UPDATE "Inspection"
SET
  "labConfirmed" = FALSE,
  "labConfirmedAt" = NULL,
  "labResultSource" = NULL,
  "labWebhookEventId" = NULL,
  "labVerifiedById" = NULL
WHERE "labConfirmed" IS TRUE
  OR "labConfirmedAt" IS NOT NULL
  OR "labResultSource" IS NOT NULL
  OR "labWebhookEventId" IS NOT NULL
  OR "labVerifiedById" IS NOT NULL;

ALTER TABLE "Inspection"
  ADD CONSTRAINT "Inspection_laboratory_provenance_check" CHECK (
    (
      "labConfirmed" IS TRUE
      AND "labConfirmedAt" IS NOT NULL
      AND "labConfirmedAt" >= "conductedAt"
      AND (
        (
          "labResultSource" = 'SIGNED_WEBHOOK'
          AND "labWebhookEventId" IS NOT NULL
          AND "labVerifiedById" IS NULL
        )
        OR (
          "labResultSource" = 'UNVERIFIED_MANUAL'
          AND "labWebhookEventId" IS NULL
          AND "labVerifiedById" IS NOT NULL
        )
      )
    )
    OR (
      "labConfirmed" IS NOT TRUE
      AND "labConfirmedAt" IS NULL
      AND "labResultSource" IS NULL
      AND "labWebhookEventId" IS NULL
      AND "labVerifiedById" IS NULL
    )
  );

CREATE TABLE "LaboratoryEvidence" (
  "id" TEXT NOT NULL,
  "inspectionId" TEXT NOT NULL,
  "webhookEventId" TEXT NOT NULL,
  "laboratoryName" TEXT NOT NULL,
  "laboratoryCountryCode" TEXT NOT NULL,
  "accreditationBody" TEXT,
  "accreditationNumber" TEXT,
  "accreditationScope" TEXT,
  "certificateRef" TEXT NOT NULL,
  "certificateSha256" TEXT NOT NULL,
  "certificateIssuedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LaboratoryEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LaboratoryEvidence_certificateSha256_check"
    CHECK ("certificateSha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "LaboratoryEvidence_countryCode_check"
    CHECK ("laboratoryCountryCode" ~ '^[A-Z]{2}$'),
  CONSTRAINT "LaboratoryEvidence_required_text_check" CHECK (
    NULLIF(BTRIM("laboratoryName"), '') IS NOT NULL
    AND NULLIF(BTRIM("certificateRef"), '') IS NOT NULL
  ),
  CONSTRAINT "LaboratoryEvidence_accreditation_check" CHECK (
    (
      "accreditationBody" IS NULL
      AND "accreditationNumber" IS NULL
      AND "accreditationScope" IS NULL
    )
    OR (
      NULLIF(BTRIM("accreditationBody"), '') IS NOT NULL
      AND NULLIF(BTRIM("accreditationNumber"), '') IS NOT NULL
      AND (
        "accreditationScope" IS NULL
        OR NULLIF(BTRIM("accreditationScope"), '') IS NOT NULL
      )
    )
  )
);

CREATE TABLE "LaboratoryAnalysis" (
  "id" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "analyte" "LaboratoryAnalyte" NOT NULL,
  "sampleId" TEXT NOT NULL,
  "samplePart" "LaboratorySamplePart" NOT NULL,
  "samplePartDetail" TEXT,
  "sampleCollectedAt" TIMESTAMP(3) NOT NULL,
  "sampleReceivedAt" TIMESTAMP(3),
  "analyzedAt" TIMESTAMP(3) NOT NULL,
  "methodType" "LaboratoryMethodType" NOT NULL,
  "methodCode" TEXT NOT NULL,
  "methodName" TEXT NOT NULL,
  "methodVersion" TEXT,
  "numericResult" DOUBLE PRECISION,
  "booleanResult" BOOLEAN,
  "concentrationUnit" "LaboratoryConcentrationUnit",
  "concentrationBasis" "LaboratoryConcentrationBasis",
  "limitOfDetection" DOUBLE PRECISION,
  "limitOfQuantification" DOUBLE PRECISION,
  "uncertainty" DOUBLE PRECISION,
  "targetGene" TEXT,
  "cycleThreshold" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LaboratoryAnalysis_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LaboratoryAnalysis_required_text_check" CHECK (
    NULLIF(BTRIM("sampleId"), '') IS NOT NULL
    AND NULLIF(BTRIM("methodCode"), '') IS NOT NULL
    AND NULLIF(BTRIM("methodName"), '') IS NOT NULL
    AND (
      "methodVersion" IS NULL
      OR NULLIF(BTRIM("methodVersion"), '') IS NOT NULL
    )
    AND (
      "analyte" <> 'WSSV'
      OR NULLIF(BTRIM("targetGene"), '') IS NOT NULL
    )
  ),
  CONSTRAINT "LaboratoryAnalysis_result_shape_check" CHECK (
    (
      "analyte" = 'METABISULFITE'
      AND "numericResult" IS NOT NULL
      AND "booleanResult" IS NULL
      AND "concentrationUnit" IS NOT NULL
      AND "concentrationBasis" IS NOT NULL
      AND "targetGene" IS NULL
      AND "cycleThreshold" IS NULL
    )
    OR
    (
      "analyte" = 'WSSV'
      AND "numericResult" IS NULL
      AND "booleanResult" IS NOT NULL
      AND "concentrationUnit" IS NULL
      AND "concentrationBasis" IS NULL
      AND "limitOfDetection" IS NULL
      AND "limitOfQuantification" IS NULL
      AND "uncertainty" IS NULL
    )
  ),
  CONSTRAINT "LaboratoryAnalysis_nonnegative_values_check" CHECK (
    COALESCE("numericResult", 0) >= 0
    AND COALESCE("limitOfDetection", 0) >= 0
    AND COALESCE("limitOfQuantification", 0) >= 0
    AND COALESCE("uncertainty", 0) >= 0
    AND COALESCE("cycleThreshold", 0) >= 0
  ),
  CONSTRAINT "LaboratoryAnalysis_limits_check" CHECK (
    "limitOfDetection" IS NULL
    OR "limitOfQuantification" IS NULL
    OR "limitOfDetection" <= "limitOfQuantification"
  ),
  CONSTRAINT "LaboratoryAnalysis_dates_check" CHECK (
    ("sampleReceivedAt" IS NULL OR "sampleReceivedAt" >= "sampleCollectedAt")
    AND "analyzedAt" >= COALESCE("sampleReceivedAt", "sampleCollectedAt")
  ),
  CONSTRAINT "LaboratoryAnalysis_other_part_check" CHECK (
    "samplePart" NOT IN ('MULTIPLE', 'OTHER')
    OR NULLIF(BTRIM("samplePartDetail"), '') IS NOT NULL
  ),
  CONSTRAINT "LaboratoryAnalysis_wssv_method_check" CHECK (
    "analyte" <> 'WSSV' OR "methodType" IN ('PCR', 'QPCR')
  ),
  CONSTRAINT "LaboratoryAnalysis_metabisulfite_method_check" CHECK (
    "analyte" <> 'METABISULFITE'
    OR "methodType" IN ('HPLC', 'SPECTROPHOTOMETRY', 'TITRATION', 'IODOMETRY', 'OTHER')
  )
);

CREATE UNIQUE INDEX "LaboratoryEvidence_inspectionId_key"
  ON "LaboratoryEvidence"("inspectionId");
CREATE UNIQUE INDEX "LaboratoryEvidence_webhookEventId_key"
  ON "LaboratoryEvidence"("webhookEventId");
CREATE INDEX "LaboratoryEvidence_certificateRef_idx"
  ON "LaboratoryEvidence"("certificateRef");
CREATE UNIQUE INDEX "LaboratoryAnalysis_evidenceId_analyte_key"
  ON "LaboratoryAnalysis"("evidenceId", "analyte");
CREATE INDEX "LaboratoryAnalysis_sampleId_idx"
  ON "LaboratoryAnalysis"("sampleId");

ALTER TABLE "LaboratoryEvidence"
  ADD CONSTRAINT "LaboratoryEvidence_inspectionId_fkey"
  FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LaboratoryEvidence"
  ADD CONSTRAINT "LaboratoryEvidence_webhookEventId_fkey"
  FOREIGN KEY ("webhookEventId") REFERENCES "WebhookEvent"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LaboratoryAnalysis"
  ADD CONSTRAINT "LaboratoryAnalysis_evidenceId_fkey"
  FOREIGN KEY ("evidenceId") REFERENCES "LaboratoryEvidence"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE FUNCTION enforce_laboratory_evidence_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "WebhookEvent" event
    JOIN "Inspection" inspection
      ON inspection."id" = NEW."inspectionId"
    WHERE event."id" = NEW."webhookEventId"
      AND event."eventType" = 'lab.result'
      AND event."processedAt" IS NULL
      AND event."payload" ->> 'inspectionId' = NEW."inspectionId"
      AND inspection."labResultSource" = 'SIGNED_WEBHOOK'
      AND inspection."labWebhookEventId" = NEW."webhookEventId"
      AND inspection."labConfirmed" IS TRUE
      AND inspection."labConfirmedAt" >= inspection."conductedAt"
      AND inspection."labConfirmedAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
      AND inspection."labReportRef" = NEW."certificateRef"
      AND NEW."certificateIssuedAt" >= inspection."conductedAt"
      AND NEW."certificateIssuedAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
  ) THEN
    RAISE EXCEPTION 'Laboratory evidence is not bound to a pending signed webhook';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "LaboratoryEvidence_bound_insert"
BEFORE INSERT ON "LaboratoryEvidence"
FOR EACH ROW
EXECUTE FUNCTION enforce_laboratory_evidence_insert();

CREATE FUNCTION enforce_laboratory_analysis_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "LaboratoryEvidence" evidence
    JOIN "WebhookEvent" event
      ON event."id" = evidence."webhookEventId"
    WHERE evidence."id" = NEW."evidenceId"
      AND event."processedAt" IS NULL
      AND NEW."analyzedAt" <= evidence."certificateIssuedAt"
      AND NEW."sampleCollectedAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
      AND (
        NEW."sampleReceivedAt" IS NULL
        OR NEW."sampleReceivedAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
      )
      AND NEW."analyzedAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
      AND NEW."analyzedAt" >= (
        SELECT inspection."conductedAt"
        FROM "Inspection" inspection
        WHERE inspection."id" = evidence."inspectionId"
      )
  ) THEN
    RAISE EXCEPTION 'Analyses can only be added while processing the signed webhook';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "LaboratoryAnalysis_bound_insert"
BEFORE INSERT ON "LaboratoryAnalysis"
FOR EACH ROW
EXECUTE FUNCTION enforce_laboratory_analysis_insert();

CREATE FUNCTION prevent_signed_inspection_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."labResultSource" = 'SIGNED_WEBHOOK' THEN
    IF TG_OP = 'DELETE'
      OR OLD."clientRequestId" IS DISTINCT FROM NEW."clientRequestId"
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

CREATE TRIGGER "Inspection_immutable_signed_evidence"
BEFORE UPDATE OR DELETE ON "Inspection"
FOR EACH ROW
EXECUTE FUNCTION prevent_signed_inspection_mutation();

CREATE FUNCTION prevent_laboratory_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND pg_trigger_depth() > 1
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Immutable laboratory evidence cannot be modified';
END;
$$;

CREATE TRIGGER "LaboratoryEvidence_immutable"
BEFORE UPDATE OR DELETE ON "LaboratoryEvidence"
FOR EACH ROW
EXECUTE FUNCTION prevent_laboratory_evidence_mutation();

CREATE TRIGGER "LaboratoryAnalysis_immutable"
BEFORE UPDATE OR DELETE ON "LaboratoryAnalysis"
FOR EACH ROW
EXECUTE FUNCTION prevent_laboratory_evidence_mutation();

CREATE FUNCTION prevent_webhook_payload_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."nonce" IS DISTINCT FROM NEW."nonce"
    OR OLD."eventType" IS DISTINCT FROM NEW."eventType"
    OR OLD."payloadHash" IS DISTINCT FROM NEW."payloadHash"
    OR OLD."payload" IS DISTINCT FROM NEW."payload"
    OR OLD."receivedAt" IS DISTINCT FROM NEW."receivedAt"
    OR (
      OLD."processedAt" IS NOT NULL
      AND OLD."processedAt" IS DISTINCT FROM NEW."processedAt"
    )
  THEN
    RAISE EXCEPTION 'Immutable webhook payload cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "WebhookEvent_immutable_payload"
BEFORE UPDATE ON "WebhookEvent"
FOR EACH ROW
EXECUTE FUNCTION prevent_webhook_payload_mutation();

CREATE FUNCTION enforce_webhook_initial_state()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."eventType" = 'lab.result' AND NEW."processedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'A laboratory webhook must begin in the pending state';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "WebhookEvent_pending_laboratory_insert"
BEFORE INSERT ON "WebhookEvent"
FOR EACH ROW
EXECUTE FUNCTION enforce_webhook_initial_state();

CREATE FUNCTION enforce_laboratory_event_completion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  evidence_record RECORD;
  metabisulfite_analysis "LaboratoryAnalysis"%ROWTYPE;
  wssv_analysis "LaboratoryAnalysis"%ROWTYPE;
  has_metabisulfite BOOLEAN;
  has_wssv BOOLEAN;
  expected_metabisulfite DOUBLE PRECISION;
  expected_wssv BOOLEAN;
BEGIN
  IF NEW."eventType" = 'lab.result'
    AND OLD."processedAt" IS NULL
    AND NEW."processedAt" IS NOT NULL
  THEN
    IF jsonb_typeof(NEW."payload") <> 'object'
      OR NOT NEW."payload" ? 'inspectionId'
      OR NOT NEW."payload" ? 'laboratory'
      OR NOT NEW."payload" ? 'certificate'
      OR NEW."payload" - ARRAY[
        'inspectionId', 'laboratory', 'certificate', 'metabisulfite', 'wssv'
      ] <> '{}'::jsonb
      OR (NEW."payload" -> 'laboratory') - ARRAY[
        'name', 'countryCode', 'accreditation'
      ] <> '{}'::jsonb
      OR (NEW."payload" -> 'certificate') - ARRAY[
        'reference', 'sha256', 'issuedAt'
      ] <> '{}'::jsonb
    THEN
      RAISE EXCEPTION 'Laboratory webhook payload shape does not match the structured expediente';
    END IF;

    SELECT
      evidence."id" AS evidence_id,
      evidence."inspectionId" AS inspection_id,
      evidence."laboratoryName" AS laboratory_name,
      evidence."laboratoryCountryCode" AS laboratory_country_code,
      evidence."accreditationBody" AS accreditation_body,
      evidence."accreditationNumber" AS accreditation_number,
      evidence."accreditationScope" AS accreditation_scope,
      evidence."certificateRef" AS certificate_ref,
      evidence."certificateSha256" AS certificate_sha256,
      evidence."certificateIssuedAt" AS certificate_issued_at,
      inspection."labConfirmed" AS lab_confirmed,
      inspection."labMetabisulfite" AS lab_metabisulfite,
      inspection."labWssvResult" AS lab_wssv_result,
      inspection."labReportRef" AS lab_report_ref,
      inspection."labConfirmedAt" AS lab_confirmed_at,
      inspection."labResultSource" AS lab_result_source,
      inspection."labWebhookEventId" AS lab_webhook_event_id,
      inspection."labVerifiedById" AS lab_verified_by_id
    INTO evidence_record
    FROM "LaboratoryEvidence" evidence
    JOIN "Inspection" inspection ON inspection."id" = evidence."inspectionId"
    WHERE evidence."webhookEventId" = NEW."id";

    IF NOT FOUND
      OR evidence_record.inspection_id IS DISTINCT FROM NEW."payload" ->> 'inspectionId'
      OR evidence_record.laboratory_name IS DISTINCT FROM NEW."payload" #>> '{laboratory,name}'
      OR evidence_record.laboratory_country_code IS DISTINCT FROM NEW."payload" #>> '{laboratory,countryCode}'
      OR evidence_record.certificate_ref IS DISTINCT FROM NEW."payload" #>> '{certificate,reference}'
      OR evidence_record.certificate_sha256 IS DISTINCT FROM NEW."payload" #>> '{certificate,sha256}'
      OR evidence_record.certificate_issued_at IS DISTINCT FROM
        ((NEW."payload" #>> '{certificate,issuedAt}')::timestamptz AT TIME ZONE 'UTC')
      OR (NEW."payload" #> '{laboratory}' ? 'accreditation') IS DISTINCT FROM
        (evidence_record.accreditation_body IS NOT NULL)
      OR evidence_record.accreditation_body IS DISTINCT FROM
        NEW."payload" #>> '{laboratory,accreditation,body}'
      OR evidence_record.accreditation_number IS DISTINCT FROM
        NEW."payload" #>> '{laboratory,accreditation,number}'
      OR COALESCE(NEW."payload" #> '{laboratory,accreditation}' ? 'scope', FALSE) IS DISTINCT FROM
        (evidence_record.accreditation_scope IS NOT NULL)
      OR evidence_record.accreditation_scope IS DISTINCT FROM
        NEW."payload" #>> '{laboratory,accreditation,scope}'
      OR evidence_record.lab_confirmed IS NOT TRUE
      OR evidence_record.lab_result_source <> 'SIGNED_WEBHOOK'
      OR evidence_record.lab_webhook_event_id IS DISTINCT FROM NEW."id"
      OR evidence_record.lab_verified_by_id IS NOT NULL
      OR evidence_record.lab_report_ref IS DISTINCT FROM evidence_record.certificate_ref
      OR evidence_record.lab_confirmed_at > NEW."processedAt"
    THEN
      RAISE EXCEPTION 'Laboratory webhook identity or inspection fields do not match the structured expediente';
    END IF;

    IF NEW."payload" #> '{laboratory}' ? 'accreditation'
      AND (NEW."payload" #> '{laboratory,accreditation}') - ARRAY[
        'body', 'number', 'scope'
      ] <> '{}'::jsonb
    THEN
      RAISE EXCEPTION 'Laboratory accreditation payload does not match the structured expediente';
    END IF;

    SELECT * INTO metabisulfite_analysis
    FROM "LaboratoryAnalysis"
    WHERE "evidenceId" = evidence_record.evidence_id
      AND "analyte" = 'METABISULFITE';
    has_metabisulfite := FOUND;

    SELECT * INTO wssv_analysis
    FROM "LaboratoryAnalysis"
    WHERE "evidenceId" = evidence_record.evidence_id
      AND "analyte" = 'WSSV';
    has_wssv := FOUND;

    IF has_metabisulfite
      AND metabisulfite_analysis."concentrationBasis" = 'EDIBLE_PORTION'
    THEN
      expected_metabisulfite := metabisulfite_analysis."numericResult";
    END IF;

    IF has_wssv THEN
      expected_wssv := wssv_analysis."booleanResult";
    END IF;

    IF (NEW."payload" ? 'metabisulfite') IS DISTINCT FROM has_metabisulfite
      OR (NEW."payload" ? 'wssv') IS DISTINCT FROM has_wssv
    THEN
      RAISE EXCEPTION 'Laboratory webhook analytes do not match the structured expediente';
    END IF;

    IF has_metabisulfite THEN
      IF (NEW."payload" -> 'metabisulfite') - ARRAY[
          'value', 'unit', 'basis', 'sample', 'method', 'analyzedAt',
          'limitOfDetection', 'limitOfQuantification', 'uncertainty'
        ] <> '{}'::jsonb
        OR (NEW."payload" #> '{metabisulfite,sample}') - ARRAY[
          'id', 'part', 'partDetail', 'collectedAt', 'receivedAt'
        ] <> '{}'::jsonb
        OR (NEW."payload" #> '{metabisulfite,method}') - ARRAY[
          'type', 'code', 'name', 'version'
        ] <> '{}'::jsonb
        OR metabisulfite_analysis."numericResult" IS DISTINCT FROM
          (NEW."payload" #>> '{metabisulfite,value}')::double precision
        OR metabisulfite_analysis."concentrationUnit"::text IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,unit}'
        OR metabisulfite_analysis."concentrationBasis"::text IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,basis}'
        OR metabisulfite_analysis."sampleId" IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,sample,id}'
        OR metabisulfite_analysis."samplePart"::text IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,sample,part}'
        OR (NEW."payload" #> '{metabisulfite,sample}' ? 'partDetail') IS DISTINCT FROM
          (metabisulfite_analysis."samplePartDetail" IS NOT NULL)
        OR metabisulfite_analysis."samplePartDetail" IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,sample,partDetail}'
        OR metabisulfite_analysis."sampleCollectedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{metabisulfite,sample,collectedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR (NEW."payload" #> '{metabisulfite,sample}' ? 'receivedAt') IS DISTINCT FROM
          (metabisulfite_analysis."sampleReceivedAt" IS NOT NULL)
        OR metabisulfite_analysis."sampleReceivedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{metabisulfite,sample,receivedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR metabisulfite_analysis."methodType"::text IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,method,type}'
        OR metabisulfite_analysis."methodCode" IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,method,code}'
        OR metabisulfite_analysis."methodName" IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,method,name}'
        OR (NEW."payload" #> '{metabisulfite,method}' ? 'version') IS DISTINCT FROM
          (metabisulfite_analysis."methodVersion" IS NOT NULL)
        OR metabisulfite_analysis."methodVersion" IS DISTINCT FROM
          NEW."payload" #>> '{metabisulfite,method,version}'
        OR metabisulfite_analysis."analyzedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{metabisulfite,analyzedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR (NEW."payload" -> 'metabisulfite' ? 'limitOfDetection') IS DISTINCT FROM
          (metabisulfite_analysis."limitOfDetection" IS NOT NULL)
        OR metabisulfite_analysis."limitOfDetection" IS DISTINCT FROM
          (NEW."payload" #>> '{metabisulfite,limitOfDetection}')::double precision
        OR (NEW."payload" -> 'metabisulfite' ? 'limitOfQuantification') IS DISTINCT FROM
          (metabisulfite_analysis."limitOfQuantification" IS NOT NULL)
        OR metabisulfite_analysis."limitOfQuantification" IS DISTINCT FROM
          (NEW."payload" #>> '{metabisulfite,limitOfQuantification}')::double precision
        OR (NEW."payload" -> 'metabisulfite' ? 'uncertainty') IS DISTINCT FROM
          (metabisulfite_analysis."uncertainty" IS NOT NULL)
        OR metabisulfite_analysis."uncertainty" IS DISTINCT FROM
          (NEW."payload" #>> '{metabisulfite,uncertainty}')::double precision
      THEN
        RAISE EXCEPTION 'Metabisulfite payload does not match the structured analysis';
      END IF;
    END IF;

    IF has_wssv THEN
      IF (NEW."payload" -> 'wssv') - ARRAY[
          'detected', 'sample', 'method', 'analyzedAt', 'targetGene',
          'cycleThreshold'
        ] <> '{}'::jsonb
        OR (NEW."payload" #> '{wssv,sample}') - ARRAY[
          'id', 'part', 'partDetail', 'collectedAt', 'receivedAt'
        ] <> '{}'::jsonb
        OR (NEW."payload" #> '{wssv,method}') - ARRAY[
          'type', 'code', 'name', 'version'
        ] <> '{}'::jsonb
        OR wssv_analysis."booleanResult" IS DISTINCT FROM
          (NEW."payload" #>> '{wssv,detected}')::boolean
        OR wssv_analysis."sampleId" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,sample,id}'
        OR wssv_analysis."samplePart"::text IS DISTINCT FROM
          NEW."payload" #>> '{wssv,sample,part}'
        OR (NEW."payload" #> '{wssv,sample}' ? 'partDetail') IS DISTINCT FROM
          (wssv_analysis."samplePartDetail" IS NOT NULL)
        OR wssv_analysis."samplePartDetail" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,sample,partDetail}'
        OR wssv_analysis."sampleCollectedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{wssv,sample,collectedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR (NEW."payload" #> '{wssv,sample}' ? 'receivedAt') IS DISTINCT FROM
          (wssv_analysis."sampleReceivedAt" IS NOT NULL)
        OR wssv_analysis."sampleReceivedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{wssv,sample,receivedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR wssv_analysis."methodType"::text IS DISTINCT FROM
          NEW."payload" #>> '{wssv,method,type}'
        OR wssv_analysis."methodCode" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,method,code}'
        OR wssv_analysis."methodName" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,method,name}'
        OR (NEW."payload" #> '{wssv,method}' ? 'version') IS DISTINCT FROM
          (wssv_analysis."methodVersion" IS NOT NULL)
        OR wssv_analysis."methodVersion" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,method,version}'
        OR wssv_analysis."analyzedAt" IS DISTINCT FROM
          ((NEW."payload" #>> '{wssv,analyzedAt}')::timestamptz AT TIME ZONE 'UTC')
        OR wssv_analysis."targetGene" IS DISTINCT FROM
          NEW."payload" #>> '{wssv,targetGene}'
        OR (NEW."payload" -> 'wssv' ? 'cycleThreshold') IS DISTINCT FROM
          (wssv_analysis."cycleThreshold" IS NOT NULL)
        OR wssv_analysis."cycleThreshold" IS DISTINCT FROM
          (NEW."payload" #>> '{wssv,cycleThreshold}')::double precision
      THEN
        RAISE EXCEPTION 'WSSV payload does not match the structured analysis';
      END IF;
    END IF;

    IF evidence_record.lab_metabisulfite IS DISTINCT FROM expected_metabisulfite
      OR evidence_record.lab_wssv_result IS DISTINCT FROM expected_wssv
    THEN
      RAISE EXCEPTION 'Signed inspection scalars do not match structured analyses';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "WebhookEvent_complete_laboratory_evidence"
BEFORE UPDATE ON "WebhookEvent"
FOR EACH ROW
EXECUTE FUNCTION enforce_laboratory_event_completion();
