-- JavaScript Date values have millisecond precision while PostgreSQL timestamps
-- retain microseconds. Accept the sub-millisecond round-trip difference without
-- relaxing the signed webhook, provenance, or future-date checks.
CREATE OR REPLACE FUNCTION enforce_laboratory_evidence_insert()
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
      AND inspection."labConfirmedAt"
        >= inspection."conductedAt" - INTERVAL '1 millisecond'
      AND inspection."labConfirmedAt"
        <= (clock_timestamp() AT TIME ZONE 'UTC')
      AND inspection."labReportRef" = NEW."certificateRef"
      AND NEW."certificateIssuedAt"
        >= inspection."conductedAt" - INTERVAL '1 millisecond'
      AND NEW."certificateIssuedAt"
        <= (clock_timestamp() AT TIME ZONE 'UTC')
  ) THEN
    RAISE EXCEPTION 'Laboratory evidence is not bound to a pending signed webhook';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION enforce_laboratory_analysis_insert()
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
        SELECT inspection."conductedAt" - INTERVAL '1 millisecond'
        FROM "Inspection" inspection
        WHERE inspection."id" = evidence."inspectionId"
      )
  ) THEN
    RAISE EXCEPTION 'Analyses can only be added while processing the signed webhook';
  END IF;
  RETURN NEW;
END;
$$;
