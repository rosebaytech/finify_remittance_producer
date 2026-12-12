BEGIN;
DROP FUNCTION IF EXISTS loan_collection.resolve_reconciliation(jsonb,jsonb);
DROP FUNCTION IF EXISTS loan_collection.revoke_mandate(jsonb,jsonb);
COMMIT;
