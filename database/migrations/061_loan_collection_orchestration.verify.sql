DO $$ BEGIN
 IF to_regclass('loan_collection.policy_versions') IS NULL THEN RAISE EXCEPTION 'policy_versions missing'; END IF;
 IF to_regclass('loan_collection.mandates') IS NULL THEN RAISE EXCEPTION 'mandates missing'; END IF;
 IF to_regclass('loan_collection.attempts') IS NULL THEN RAISE EXCEPTION 'attempts missing'; END IF;
 IF to_regclass('loan_collection.reconciliation_cases') IS NULL THEN RAISE EXCEPTION 'reconciliation_cases missing'; END IF;
 IF to_regprocedure('loan_collection.create_policy(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'create_policy missing'; END IF;
 IF to_regprocedure('loan_collection.create_attempt(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'create_attempt missing'; END IF;
 IF to_regprocedure('loan_collection.record_attempt_result(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'record_attempt_result missing'; END IF;
 IF to_regprocedure('loan_collection.record_servicing_posting(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'record_servicing_posting missing'; END IF;
END $$;
