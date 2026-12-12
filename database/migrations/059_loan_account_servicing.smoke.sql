\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
 base_context jsonb:=jsonb_build_object('correlationId','00000000-0000-4000-8000-000000000159','actor','smoke-maker');
 created jsonb;disbursed jsonb;resulted jsonb;due_result jsonb;charged jsonb;repaid jsonb;recommended jsonb;transitioned jsonb;
 v_account_id uuid;attempt_id uuid;case_id uuid;first_instalment uuid;
BEGIN
 SELECT result INTO created FROM loan_account.create_account(jsonb_build_object(
  'application',jsonb_build_object('id','00000000-0000-4000-8000-000000000201','customerId','SMOKE','countryCode','KE'),
  'offer',jsonb_build_object('id','00000000-0000-4000-8000-000000000202','productVersionId','00000000-0000-4000-8000-000000000203','financingBankId','00000000-0000-4000-8000-000000000204','currency','KES','approvedAmount','100.00','calculationSnapshot',jsonb_build_object('result',jsonb_build_object('instalments','[]'::jsonb))),
  'schedule',jsonb_build_array(
    jsonb_build_object('instalmentNumber',1,'dueDate','2026-12-01','principal','50.00','interest','5.00','balloon','0.00'),
    jsonb_build_object('instalmentNumber',2,'dueDate','2027-01-01','principal','50.00','interest','2.00','balloon','0.00')),
  'allocationPolicy',jsonb_build_object('version','SMOKE-1','bands',jsonb_build_array(jsonb_build_object('fromDpd',0,'toDpd',9999,'order',jsonb_build_array('FEE','PENALTY','INTEREST','PRINCIPAL'),'futurePrincipal',false))),
  'businessDate','2026-11-30'),base_context||jsonb_build_object('idempotencyKey','059-create'));
 v_account_id:=(created->>'loanAccountId')::uuid;
 IF created->>'status'<>'PENDING_ACTIVATION'THEN RAISE EXCEPTION 'create failed';END IF;

 SELECT result INTO disbursed FROM loan_account.create_disbursement(jsonb_build_object('accountId',v_account_id,'sourceWalletId','BANK-WALLET','destinationWalletId','CUSTOMER-WALLET','grossAmount','100.00','disbursementCharge','2.00','businessDate','2026-11-30'),base_context||jsonb_build_object('idempotencyKey','059-disburse'));
 attempt_id:=(disbursed->>'attemptId')::uuid;
 SELECT result INTO resulted FROM loan_account.record_disbursement_result(jsonb_build_object('accountId',v_account_id,'attemptId',attempt_id,'status','SUCCEEDED','externalReference','WALLET-SMOKE-1','businessDate','2026-11-30'),base_context||jsonb_build_object('idempotencyKey','059-result'));
 IF resulted->>'accountStatus'<>'ACTIVE'THEN RAISE EXCEPTION 'activation failed';END IF;

 SELECT result INTO due_result FROM loan_account.process_due(jsonb_build_object('accountId',v_account_id,'businessDate','2026-12-05'),base_context||jsonb_build_object('idempotencyKey','059-due'));
 IF (due_result->>'dpd')::integer<>4 THEN RAISE EXCEPTION 'DPD mismatch';END IF;
 SELECT id INTO first_instalment FROM loan_account.instalments WHERE account_id=v_account_id AND instalment_number=1;

 SELECT result INTO charged FROM loan_account.assess_charge(jsonb_build_object('accountId',v_account_id,'instalmentId',first_instalment,'component','FEE','code','LATE_FEE','amount','3.00','reason','Smoke late fee','businessDate','2026-12-05'),base_context||jsonb_build_object('idempotencyKey','059-charge'));
 SELECT result INTO repaid FROM loan_account.apply_repayment(jsonb_build_object('accountId',v_account_id,'source','MANUAL','walletTransactionId','WALLET-REPAY-SMOKE-1','amount','20.00','effectiveDate','2026-12-05','businessDate','2026-12-05'),base_context||jsonb_build_object('idempotencyKey','059-repay'));
 IF repaid->>'allocatedAmount'<>'20.00'AND (repaid->>'allocatedAmount')::numeric<>20 THEN RAISE EXCEPTION 'allocation mismatch';END IF;
 IF (SELECT count(*) FROM loan_account.repayment_allocations WHERE repayment_id=(repaid->>'repaymentId')::uuid)<>3 THEN RAISE EXCEPTION 'allocation order mismatch';END IF;

 SELECT result INTO recommended FROM loan_account.recommend_write_off(jsonb_build_object('accountId',v_account_id,'components',jsonb_build_array(jsonb_build_object('component','PRINCIPAL','amount','38.00')),'reason','Smoke recommendation','businessDate','2026-12-05'),base_context||jsonb_build_object('idempotencyKey','059-wo-rec'));
 case_id:=(recommended->>'writeOffCaseId')::uuid;
 SELECT result INTO transitioned FROM loan_account.transition_write_off(jsonb_build_object('accountId',v_account_id,'caseId',case_id,'action','SUBMIT','reason','Submit smoke','businessDate','2026-12-05'),base_context||jsonb_build_object('idempotencyKey','059-wo-submit'));
 SELECT result INTO transitioned FROM loan_account.transition_write_off(jsonb_build_object('accountId',v_account_id,'caseId',case_id,'action','APPROVE','reason','Approve smoke','businessDate','2026-12-05'),jsonb_build_object('idempotencyKey','059-wo-approve','correlationId','00000000-0000-4000-8000-000000000159','actor','smoke-checker'));
 SELECT result INTO transitioned FROM loan_account.transition_write_off(jsonb_build_object('accountId',v_account_id,'caseId',case_id,'action','EXECUTE','reason','Execute smoke','businessDate','2026-12-05'),jsonb_build_object('idempotencyKey','059-wo-execute','correlationId','00000000-0000-4000-8000-000000000159','actor','smoke-executor'));
 IF transitioned->>'status'<>'EXECUTED'THEN RAISE EXCEPTION 'write-off failed';END IF;
 IF (SELECT count(*) FROM loan_account.outbox_events WHERE subject_id=v_account_id AND event_type='AccountingInstructionCreated.v1')<>4 THEN RAISE EXCEPTION 'accounting instruction count mismatch';END IF;
END $$;
ROLLBACK;
