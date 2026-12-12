\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF to_regclass('loan_account.prepayments')IS NULL THEN RAISE EXCEPTION 'prepayments missing';END IF;
 IF to_regclass('loan_account.settlement_quotes')IS NULL THEN RAISE EXCEPTION 'settlement quotes missing';END IF;
 IF to_regprocedure('loan_account.apply_term_reduction_prepayment(jsonb,jsonb)')IS NULL THEN RAISE EXCEPTION 'prepayment function missing';END IF;
 IF to_regprocedure('loan_account.complete_settlement(jsonb,jsonb)')IS NULL THEN RAISE EXCEPTION 'settlement function missing';END IF;
END $$;
ROLLBACK;
