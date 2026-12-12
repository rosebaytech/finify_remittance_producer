DO $$
BEGIN
  IF to_regprocedure('loan_collection.revoke_mandate(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'revoke_mandate is missing'; END IF;
  IF to_regprocedure('loan_collection.resolve_reconciliation(jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'resolve_reconciliation is missing'; END IF;
END $$;
