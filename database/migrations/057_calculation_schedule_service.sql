BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS calculation;

CREATE TABLE calculation.formula_versions (
  code varchar(60) PRIMARY KEY,
  status varchar(20) NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
  description text NOT NULL,
  capabilities jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO calculation.formula_versions(code,status,description,capabilities)
VALUES('HPA_TERM_V1','ACTIVE','HPA term-loan calculation formula version 1',
  '{"strategies":["REDUCING_BALANCE","FLAT","ZERO_INTEREST"],"instalmentMethods":["EQUAL_INSTALMENT","EQUAL_PRINCIPAL"],"dayCountConventions":["FIXED_PERIODIC"],"balloon":true}'::jsonb);

CREATE TABLE calculation.schedule_calculations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key varchar(200) NOT NULL UNIQUE,
  input_hash char(64) NOT NULL,
  formula_version varchar(60) NOT NULL REFERENCES calculation.formula_versions(code),
  product_version_id uuid NOT NULL,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  financing_bank_id uuid NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  business_date date NOT NULL,
  financed_amount numeric(28,8) NOT NULL CHECK (financed_amount > 0),
  total_principal numeric(28,8) NOT NULL,
  total_interest numeric(28,8) NOT NULL,
  total_payment numeric(28,8) NOT NULL,
  request_snapshot jsonb NOT NULL,
  result_snapshot jsonb NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX schedule_calculation_subject ON calculation.schedule_calculations(product_version_id,created_at);
CREATE INDEX schedule_calculation_correlation ON calculation.schedule_calculations(correlation_id,created_at);

CREATE TABLE calculation.trace_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  calculation_id uuid NOT NULL REFERENCES calculation.schedule_calculations(id),
  relation_type varchar(80) NOT NULL,
  target_type varchar(80) NOT NULL,
  target_id varchar(160) NOT NULL,
  target_version varchar(80) NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(calculation_id,relation_type,target_type,target_id)
);

CREATE TABLE calculation.outbox_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type varchar(120) NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  producer varchar(100) NOT NULL DEFAULT 'calculation-schedule-service',
  producer_version varchar(30) NOT NULL DEFAULT '0.1.0',
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  business_date date NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  idempotency_key varchar(200) NOT NULL,
  country_code char(2) NOT NULL,
  financing_bank_id uuid NOT NULL,
  currency char(3) NOT NULL,
  subject_type varchar(80) NOT NULL,
  subject_id uuid NOT NULL,
  data jsonb NOT NULL,
  published_at timestamptz NULL,
  publish_attempts integer NOT NULL DEFAULT 0
);

CREATE INDEX calculation_outbox_unpublished ON calculation.outbox_events(occurred_at) WHERE published_at IS NULL;

CREATE OR REPLACE FUNCTION calculation.record_schedule_calculation(
  p_request jsonb,
  p_result jsonb,
  p_context jsonb
)
RETURNS TABLE(calculation_id uuid, duplicate boolean, correlation_id uuid)
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing calculation.schedule_calculations%ROWTYPE;
  v_id uuid;
  v_hash char(64) := encode(digest(p_request::text,'sha256'),'hex');
  v_correlation uuid := (p_context->>'correlationId')::uuid;
  v_causation uuid := nullif(p_context->>'causationId','')::uuid;
  v_idempotency varchar := nullif(trim(p_context->>'idempotencyKey'),'');
  v_link jsonb;
BEGIN
  IF v_idempotency IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_idempotency,0));
  SELECT * INTO v_existing FROM calculation.schedule_calculations
   WHERE idempotency_key=v_idempotency FOR UPDATE;
  IF FOUND THEN
    IF v_existing.input_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF;
    RETURN QUERY SELECT v_existing.id,true,v_existing.correlation_id;
    RETURN;
  END IF;
  PERFORM 1 FROM calculation.formula_versions
   WHERE code=p_request->>'formulaVersion' AND status='ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'Formula version is not active'; END IF;
  INSERT INTO calculation.schedule_calculations(
    idempotency_key,input_hash,formula_version,product_version_id,country_code,financing_bank_id,currency,
    business_date,financed_amount,total_principal,total_interest,total_payment,request_snapshot,result_snapshot,
    correlation_id,causation_id
  ) VALUES(
    v_idempotency,v_hash,p_request->>'formulaVersion',(p_request->>'productVersionId')::uuid,
    upper(p_request->>'countryCode'),(p_request->>'financingBankId')::uuid,upper(p_request->>'currency'),
    (p_request->>'businessDate')::date,(p_request->>'financedAmount')::numeric,(p_result->>'totalPrincipal')::numeric,
    (p_result->>'totalInterest')::numeric,(p_result->>'totalPayment')::numeric,p_request,p_result,
    v_correlation,v_causation
  ) RETURNING id INTO v_id;
  FOR v_link IN SELECT value FROM jsonb_array_elements(p_result->'traceLinks') LOOP
    INSERT INTO calculation.trace_links(calculation_id,relation_type,target_type,target_id,target_version)
    VALUES(v_id,v_link->>'relationType',v_link->>'targetType',v_link->>'targetId',v_link->>'targetVersion');
  END LOOP;
  INSERT INTO calculation.outbox_events(
    event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,
    currency,subject_type,subject_id,data
  ) VALUES(
    'ScheduleCalculated.v1',(p_request->>'businessDate')::date,v_correlation,v_causation,v_idempotency,
    upper(p_request->>'countryCode'),(p_request->>'financingBankId')::uuid,upper(p_request->>'currency'),
    'SCHEDULE_CALCULATION',v_id,
    jsonb_build_object('calculationId',v_id,'productVersionId',p_request->>'productVersionId',
                       'formulaVersion',p_request->>'formulaVersion','totals',
                       jsonb_build_object('principal',p_result->>'totalPrincipal','interest',p_result->>'totalInterest',
                                          'payment',p_result->>'totalPayment'))
  );
  RETURN QUERY SELECT v_id,false,v_correlation;
END;
$$;

REVOKE ALL ON SCHEMA calculation FROM PUBLIC;
COMMIT;
