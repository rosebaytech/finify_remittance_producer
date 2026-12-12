\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF to_regclass('loan_account.accounts')IS NULL THEN RAISE EXCEPTION 'accounts missing';END IF;
 IF to_regclass('loan_account.instalments')IS NULL THEN RAISE EXCEPTION 'instalments missing';END IF;
 IF to_regclass('loan_account.disbursement_attempts')IS NULL THEN RAISE EXCEPTION 'disbursements missing';END IF;
 IF to_regclass('loan_account.repayments')IS NULL THEN RAISE EXCEPTION 'repayments missing';END IF;
 IF to_regclass('loan_account.write_off_cases')IS NULL THEN RAISE EXCEPTION 'write-offs missing';END IF;
 IF to_regprocedure('loan_account.apply_repayment(jsonb,jsonb)')IS NULL THEN RAISE EXCEPTION 'repayment function missing';END IF;
 IF to_regprocedure('loan_account.emit_accounting_instruction(uuid,character varying,date,uuid,character varying,jsonb)')IS NULL THEN RAISE EXCEPTION 'accounting instruction function missing';END IF;
 IF to_regprocedure('loan_account.transition_write_off(jsonb,jsonb)')IS NULL THEN RAISE EXCEPTION 'write-off function missing';END IF;
END $$;
ROLLBACK;
