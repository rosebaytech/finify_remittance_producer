\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  v_created jsonb;
  v_submitted jsonb;
  v_cancelled jsonb;
  v_application_id uuid;
  v_context jsonb := jsonb_build_object(
    'idempotencyKey','smoke-create-058',
    'correlationId','00000000-0000-4000-8000-000000000058',
    'actor','migration-smoke-test'
  );
BEGIN
  SELECT result INTO v_created FROM loan_origination.create_application(
    jsonb_build_object(
      'customerId','SMOKE-CUSTOMER',
      'productVersionId','00000000-0000-4000-8000-000000000101',
      'requestedAmount','1000.00',
      'currency','KES',
      'countryCode','KE',
      'channel','API',
      'dateOfBirth','1990-01-01',
      'businessDate','2026-12-05',
      'ageYears',36,
      'mobileHash',repeat('a',64),
      'nationalIdHash',repeat('b',64),
      'maskedMobile','******1234',
      'maskedNationalId','******5678',
      'productSnapshot',jsonb_build_object('productCode','HPA-SMOKE')
    ),v_context
  );
  IF v_created->>'status'<>'DRAFT' THEN RAISE EXCEPTION 'create status mismatch'; END IF;
  v_application_id := (v_created->>'applicationId')::uuid;

  SELECT result INTO v_submitted FROM loan_origination.submit_application(
    jsonb_build_object('applicationId',v_application_id,'businessDate','2026-12-05'),
    v_context || jsonb_build_object('idempotencyKey','smoke-submit-058')
  );
  IF v_submitted->>'status'<>'UNDER_REVIEW' THEN RAISE EXCEPTION 'submit status mismatch'; END IF;
  IF v_submitted#>>'{signals,APPLICATIONS_TODAY}'<>'1' THEN RAISE EXCEPTION 'attempt signal mismatch'; END IF;

  SELECT result INTO v_cancelled FROM loan_origination.cancel_application(
    jsonb_build_object('applicationId',v_application_id,'businessDate','2026-12-05','reason','Migration smoke test'),
    v_context || jsonb_build_object('idempotencyKey','smoke-cancel-058')
  );
  IF v_cancelled->>'status'<>'CANCELLED' THEN RAISE EXCEPTION 'cancel status mismatch'; END IF;
END $$;
ROLLBACK;
