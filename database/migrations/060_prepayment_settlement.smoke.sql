\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
 ctx jsonb:=jsonb_build_object('correlationId','00000000-0000-4000-8000-000000000160','actor','smoke-operator');
 created jsonb;requested jsonb;confirmed jsonb;prepaid jsonb;charged jsonb;quoted jsonb;settled jsonb;
 v_account_id uuid;attempt_id uuid;quote_id uuid;
BEGIN
 SELECT result INTO created FROM loan_account.create_account(jsonb_build_object(
  'application',jsonb_build_object('id','00000000-0000-4000-8000-000000000301','customerId','SMOKE-060','countryCode','KE'),
  'offer',jsonb_build_object('id','00000000-0000-4000-8000-000000000302','productVersionId','00000000-0000-4000-8000-000000000303','financingBankId','00000000-0000-4000-8000-000000000304','currency','KES','approvedAmount','100.00','calculationSnapshot','{}'::jsonb),
  'schedule',jsonb_build_array(
   jsonb_build_object('instalmentNumber',1,'dueDate','2027-01-05','principal','30.00','interest','3.00','balloon','0.00'),
   jsonb_build_object('instalmentNumber',2,'dueDate','2027-02-05','principal','30.00','interest','2.00','balloon','0.00'),
   jsonb_build_object('instalmentNumber',3,'dueDate','2027-03-05','principal','40.00','interest','1.00','balloon','0.00')),
  'allocationPolicy',jsonb_build_object('version','SMOKE-060','bands',jsonb_build_array(jsonb_build_object('fromDpd',0,'toDpd',9999,'order',jsonb_build_array('FEE','INTEREST','PRINCIPAL')))),
  'businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-create'));
 v_account_id:=(created->>'loanAccountId')::uuid;
 SELECT result INTO requested FROM loan_account.create_disbursement(jsonb_build_object('accountId',v_account_id,'sourceWalletId','BANK','destinationWalletId','CUSTOMER','grossAmount','100.00','disbursementCharge','1.00','businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-disburse'));
 attempt_id:=(requested->>'attemptId')::uuid;
 SELECT result INTO confirmed FROM loan_account.record_disbursement_result(jsonb_build_object('accountId',v_account_id,'attemptId',attempt_id,'status','SUCCEEDED','externalReference','060-DISB','businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-confirm'));

 SELECT result INTO prepaid FROM loan_account.apply_term_reduction_prepayment(jsonb_build_object(
  'accountId',v_account_id,'calculationId','00000000-0000-4000-8000-000000000305','walletTransactionId','060-PREPAY','amount','40.00','effectiveDate','2026-12-05','businessDate','2026-12-05',
  'calculationSnapshot',jsonb_build_object('calculationId','00000000-0000-4000-8000-000000000305'),
  'schedule',jsonb_build_array(
   jsonb_build_object('instalmentNumber',1,'dueDate','2027-01-05','principal','30.00','interest','2.00','balloon','0.00'),
   jsonb_build_object('instalmentNumber',2,'dueDate','2027-02-05','principal','30.00','interest','1.00','balloon','0.00'))),ctx||jsonb_build_object('idempotencyKey','060-prepay'));
 IF (prepaid->>'previousTerm')::integer<>3 OR(prepaid->>'newTerm')::integer<>2 OR(prepaid->>'principalOutstanding')::numeric<>60 THEN RAISE EXCEPTION 'term reduction mismatch';END IF;
 IF (SELECT count(*) FROM loan_account.instalments WHERE account_id=v_account_id AND schedule_version=2)<>2 THEN RAISE EXCEPTION 'replacement schedule mismatch';END IF;

 SELECT result INTO charged FROM loan_account.assess_charge(jsonb_build_object('accountId',v_account_id,'component','FEE','code','SETTLEMENT_ADMIN','amount','1.00','reason','Settlement administration','businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-charge'));
 SELECT result INTO quoted FROM loan_account.issue_settlement_quote(jsonb_build_object('accountId',v_account_id,'earlySettlementFee','2.00','interestRebate','1.00','waiverAmount','1.00','confirmedUnallocatedFunds','0.00','validUntil','2026-12-31T23:59:59Z','policySnapshot',jsonb_build_object('version','SETTLE-1'),'approvalReference','APPROVAL-060','businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-quote'));
 quote_id:=(quoted->>'quoteId')::uuid;
 IF (quoted->>'quoteAmount')::numeric<>64 THEN RAISE EXCEPTION 'settlement quote mismatch';END IF;
 SELECT result INTO settled FROM loan_account.complete_settlement(jsonb_build_object('accountId',v_account_id,'quoteId',quote_id,'walletTransactionId','060-SETTLE','amount','64.00','effectiveDate','2026-12-05','businessDate','2026-12-05'),ctx||jsonb_build_object('idempotencyKey','060-settle'));
 IF settled->>'status'<>'SETTLED'THEN RAISE EXCEPTION 'settlement completion mismatch';END IF;
 IF (SELECT count(*) FROM loan_account.outbox_events WHERE subject_id=v_account_id AND event_type='AccountingInstructionCreated.v1'AND data->>'instructionType'IN('PRINCIPAL_PREPAYMENT','LOAN_SETTLEMENT'))<>2 THEN RAISE EXCEPTION 'accounting instruction mismatch';END IF;
END $$;
ROLLBACK;
