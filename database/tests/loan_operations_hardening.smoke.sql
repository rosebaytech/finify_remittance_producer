\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  v_bank uuid := '10000000-0000-0000-0000-000000000001';
  v_account uuid := '20000000-0000-0000-0000-000000000001';
  v_policy uuid;
  v_mandate uuid;
  v_attempt uuid;
  v_case uuid;
  v_instruction uuid;
  v_result jsonb;
BEGIN
  SELECT result INTO v_result FROM loan_collection.create_policy(
    jsonb_build_object(
      'code','SMOKE_COLLECTION','countryCode','CD','financingBankId',v_bank,
      'configuration',jsonb_build_object('dpdBands',jsonb_build_array(jsonb_build_object('minDpd',0,'maxDpd',30))),
      'effectiveFrom',CURRENT_DATE,'businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-policy-create','actor','maker')
  );
  v_policy := (v_result->>'policyVersionId')::uuid;

  PERFORM result FROM loan_collection.transition_policy(
    jsonb_build_object('policyVersionId',v_policy,'action','SUBMIT','businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-policy-submit','actor','maker')
  );
  PERFORM result FROM loan_collection.transition_policy(
    jsonb_build_object('policyVersionId',v_policy,'action','APPROVE','businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-policy-approve','actor','checker')
  );
  PERFORM result FROM loan_collection.transition_policy(
    jsonb_build_object('policyVersionId',v_policy,'action','ACTIVATE','businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-policy-activate','actor','operator')
  );

  SELECT result INTO v_result FROM loan_collection.create_mandate(
    jsonb_build_object(
      'accountId',v_account,'customerId','smoke-customer','countryCode','CD','financingBankId',v_bank,
      'channel','WALLET_AUTO_DEBIT','walletOrAccountRef','wallet-smoke','scope','CURRENT_LOAN',
      'consentReference','smoke-consent','consentSnapshot',jsonb_build_object('source','smoke'),
      'maxDebitAmount','100','validFrom',CURRENT_TIMESTAMP - interval '1 minute',
      'consentedAt',CURRENT_TIMESTAMP - interval '1 minute','businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-mandate','actor','customer')
  );
  v_mandate := (v_result->>'mandateId')::uuid;

  SELECT result INTO v_result FROM loan_collection.create_attempt(
    jsonb_build_object(
      'accountId',v_account,'mandateId',v_mandate,'policyVersionId',v_policy,
      'triggerType','DUE_DATE','amount','25','currency','CDF','dpd',0,
      'scheduledFor',CURRENT_TIMESTAMP,'balanceSnapshot',jsonb_build_object('outstanding','100'),
      'businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-attempt','actor','scheduler')
  );
  v_attempt := (v_result->>'attemptId')::uuid;

  PERFORM result FROM loan_collection.record_attempt_result(
    jsonb_build_object(
      'attemptId',v_attempt,'status','SUCCEEDED','provider','wallet',
      'providerReference','provider-smoke','walletTransactionId','wallet-transaction-smoke',
      'effectiveDate',CURRENT_DATE,'businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-provider-result','actor','wallet-adapter')
  );
  PERFORM result FROM loan_collection.record_servicing_posting(
    jsonb_build_object(
      'attemptId',v_attempt,'posted',false,'failureReason','simulated servicing timeout',
      'servicingResponse',jsonb_build_object(),'businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-servicing-posting','actor','loan-collection-service')
  );
  IF NOT EXISTS (
    SELECT 1 FROM loan_collection.reconciliation_cases
    WHERE attempt_id=v_attempt AND discrepancy_type='PROVIDER_SUCCESS_SERVICING_FAILED' AND status='OPEN'
  ) THEN RAISE EXCEPTION 'Collection reconciliation case was not created'; END IF;
  SELECT id INTO v_case FROM loan_collection.reconciliation_cases WHERE attempt_id=v_attempt AND status='OPEN';
  PERFORM result FROM loan_collection.record_servicing_posting(
    jsonb_build_object('attemptId',v_attempt,'posted',true,'servicingResponse',jsonb_build_object('repaymentId','smoke'),'businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-servicing-retry','actor','loan-collection-service')
  );
  PERFORM result FROM loan_collection.resolve_reconciliation(
    jsonb_build_object('caseId',v_case,'action','RESOLVE','resolution','Posting retry succeeded','businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-reconciliation-resolve','actor','operations')
  );
  IF NOT EXISTS (SELECT 1 FROM loan_collection.reconciliation_cases WHERE id=v_case AND status='RESOLVED') THEN
    RAISE EXCEPTION 'Collection reconciliation case was not resolved';
  END IF;
  PERFORM result FROM loan_collection.revoke_mandate(
    jsonb_build_object('mandateId',v_mandate,'reason','Customer withdrew consent','businessDate',CURRENT_DATE),
    jsonb_build_object('idempotencyKey','smoke-mandate-revoke','actor','operations')
  );
  IF NOT EXISTS (SELECT 1 FROM loan_collection.mandates WHERE id=v_mandate AND status='REVOKED') THEN
    RAISE EXCEPTION 'Collection mandate was not revoked';
  END IF;

  INSERT INTO loan_account.accounts(
    id,account_number,application_id,offer_id,customer_id,product_version_id,financing_bank_id,
    country_code,currency,status,original_principal,principal_outstanding,interest_outstanding,
    allocation_policy,offer_snapshot,calculation_snapshot,correlation_id,created_by
  ) VALUES (
    v_account,'SMOKE-ACCOUNT','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',
    'smoke-customer','50000000-0000-0000-0000-000000000001',v_bank,'CD','CDF','ACTIVE',100,100,10,
    jsonb_build_object('bands',jsonb_build_array()),jsonb_build_object(),jsonb_build_object(),gen_random_uuid(),'smoke'
  );
  PERFORM loan_account.emit_accounting_instruction(
    v_account,'REPAYMENT_APPLIED',CURRENT_DATE,gen_random_uuid(),'smoke-accounting',
    jsonb_build_object('amount','25')
  );
  SELECT id INTO v_instruction FROM loan_account.accounting_instructions WHERE account_id=v_account;
  PERFORM result FROM loan_account.record_accounting_instruction_result(
    jsonb_build_object(
      'accountId',v_account,'instructionId',v_instruction,'status','POSTED',
      'externalJournalId','journal-smoke','businessDate',CURRENT_DATE
    ),
    jsonb_build_object('idempotencyKey','smoke-accounting-result','actor','accounting-adapter')
  );
  IF NOT EXISTS (
    SELECT 1 FROM loan_account.accounting_instructions
    WHERE id=v_instruction AND status='POSTED' AND external_journal_id='journal-smoke' AND attempt_count=1
  ) THEN RAISE EXCEPTION 'Accounting acknowledgement was not recorded'; END IF;
END $$;

ROLLBACK;
