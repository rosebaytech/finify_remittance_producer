\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF to_regclass('loan_origination.applications') IS NULL THEN RAISE EXCEPTION 'applications table missing'; END IF;
  IF to_regclass('loan_origination.application_history') IS NULL THEN RAISE EXCEPTION 'history table missing'; END IF;
  IF to_regclass('loan_origination.offers') IS NULL THEN RAISE EXCEPTION 'offers table missing'; END IF;
  IF to_regclass('loan_origination.outbox_events') IS NULL THEN RAISE EXCEPTION 'outbox table missing'; END IF;
  IF to_regprocedure('loan_origination.create_application(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'create function missing'; END IF;
  IF to_regprocedure('loan_origination.accept_offer(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'accept function missing'; END IF;
  IF to_regprocedure('loan_origination.cancel_application(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'cancel function missing'; END IF;
END $$;
ROLLBACK;
