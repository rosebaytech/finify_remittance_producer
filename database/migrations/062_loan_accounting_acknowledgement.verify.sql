DO $$
BEGIN
  IF to_regclass('loan_account.accounting_instructions') IS NULL THEN
    RAISE EXCEPTION 'loan_account.accounting_instructions is missing';
  END IF;
  IF to_regprocedure('loan_account.record_accounting_instruction_result(jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'record_accounting_instruction_result is missing';
  END IF;
END $$;

SELECT status,count(*)
FROM loan_account.accounting_instructions
GROUP BY status
ORDER BY status;
