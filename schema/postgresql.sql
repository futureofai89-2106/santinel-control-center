CREATE TYPE kpi_event_type AS ENUM (
  'SCHEDULED','DELIVERED','REPORTED','VERIFIED','UNSAFE_INTERACTION',
  'CRITICAL_REAL_ACTION','EXCLUDED','BOUNCED'
);

CREATE TABLE kpi_events (
  event_id text PRIMARY KEY,
  tenant_id text NOT NULL,
  campaign_id text NOT NULL,
  scenario_id text NOT NULL,
  participant_id char(64) NOT NULL,
  cohort text NOT NULL CHECK (cohort IN ('Finance','HR','IT')),
  type kpi_event_type NOT NULL,
  occurred_at timestamptz NOT NULL,
  verification_eligible boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT metadata_is_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX kpi_events_campaign_cohort_time
  ON kpi_events (tenant_id, campaign_id, cohort, occurred_at);

-- Revoke UPDATE/DELETE in production and grant the ingestion identity INSERT only.
-- Apply row-level security by tenant_id and archive partitions under the retention policy.