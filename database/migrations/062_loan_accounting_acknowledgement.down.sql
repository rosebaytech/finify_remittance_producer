BEGIN;

DROP FUNCTION IF EXISTS loan_account.record_accounting_instruction_result(jsonb,jsonb);

CREATE OR REPLACE FUNCTION loan_account.emit_accounting_instruction(p_account uuid,p_instruction varchar,p_date date,p_correlation uuid,p_key varchar,p_data jsonb)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO loan_account.outbox_events(event_type,business_date,correlation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
 SELECT 'AccountingInstructionCreated.v1',p_date,p_correlation,p_key||':accounting:'||p_instruction,country_code,financing_bank_id,currency,'LOAN_ACCOUNT',id,
   jsonb_build_object('instructionType',p_instruction,'loanAccountId',id,'productVersionId',product_version_id,'applicationId',application_id,'components',p_data)
 FROM loan_account.accounts WHERE id=p_account;
END $$;

DROP TABLE IF EXISTS loan_account.accounting_instructions;

COMMIT;
