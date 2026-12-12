BEGIN;

ALTER TABLE loan_account.accounts ADD COLUMN current_schedule_version integer NOT NULL DEFAULT 1;
ALTER TABLE loan_account.accounts ADD COLUMN latest_calculation_snapshot jsonb NULL;

ALTER TABLE loan_account.instalments DROP CONSTRAINT IF EXISTS instalments_account_id_instalment_number_key;
ALTER TABLE loan_account.instalments ADD COLUMN schedule_version integer NOT NULL DEFAULT 1;
ALTER TABLE loan_account.instalments ADD COLUMN schedule_source varchar(30) NOT NULL DEFAULT 'ORIGINAL';
ALTER TABLE loan_account.instalments ADD COLUMN superseded_at timestamptz NULL;
ALTER TABLE loan_account.instalments ADD CONSTRAINT instalments_account_schedule_number_key UNIQUE(account_id,schedule_version,instalment_number);

ALTER TABLE loan_account.repayments DROP CONSTRAINT IF EXISTS repayments_source_check;
ALTER TABLE loan_account.repayments ADD CONSTRAINT repayments_source_check CHECK(source IN('MANUAL','AUTO_DEBIT','RECOVERY','PREPAYMENT','SETTLEMENT'));

CREATE TABLE loan_account.prepayments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES loan_account.accounts(id),repayment_id uuid NOT NULL REFERENCES loan_account.repayments(id),
 calculation_id uuid NOT NULL,amount numeric(28,8) NOT NULL CHECK(amount>0),previous_schedule_version integer NOT NULL,new_schedule_version integer NOT NULL,
 previous_term integer NOT NULL,new_term integer NOT NULL,previous_interest_outstanding numeric(28,8) NOT NULL,new_interest_outstanding numeric(28,8) NOT NULL,
 effective_date date NOT NULL,business_date date NOT NULL,calculation_snapshot jsonb NOT NULL,created_by varchar(120) NOT NULL,created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(account_id,new_schedule_version),UNIQUE(calculation_id)
);

CREATE TABLE loan_account.settlement_quotes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES loan_account.accounts(id),status varchar(20) NOT NULL CHECK(status IN('ISSUED','COMPLETED','EXPIRED','CANCELLED')),
 previous_account_status varchar(40) NOT NULL,components jsonb NOT NULL,quote_amount numeric(28,8) NOT NULL CHECK(quote_amount>=0),valid_until timestamptz NOT NULL,
 policy_snapshot jsonb NOT NULL,approval_reference varchar(200) NULL,wallet_transaction_id varchar(200) NULL UNIQUE,issued_by varchar(120) NOT NULL,completed_by varchar(120) NULL,
 business_date date NOT NULL,issued_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,completed_at timestamptz NULL
);
CREATE UNIQUE INDEX one_live_settlement_quote ON loan_account.settlement_quotes(account_id) WHERE status='ISSUED';

CREATE OR REPLACE FUNCTION loan_account.apply_term_reduction_prepayment(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE a loan_account.accounts%ROWTYPE;k varchar:=c->>'idempotencyKey';h char(64):=encode(digest(p::text,'sha256'),'hex');receipt loan_account.command_receipts%ROWTYPE;
 corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());pay uuid:=gen_random_uuid();pre uuid:=gen_random_uuid();amt numeric:=(p->>'amount')::numeric;
 new_principal numeric;new_interest numeric;calculated_principal numeric;old_term integer;new_term integer;new_version integer;line jsonb;resp jsonb;interest_rebate numeric;
BEGIN
 IF k IS NULL THEN RAISE EXCEPTION 'Idempotency key is required';END IF;PERFORM pg_advisory_xact_lock(hashtextextended('TERM_PREPAYMENT:'||k,0));
 SELECT * INTO receipt FROM loan_account.command_receipts WHERE command_name='TERM_PREPAYMENT'AND idempotency_key=k;
 IF FOUND THEN IF receipt.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT receipt.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO a FROM loan_account.accounts WHERE id=(p->>'accountId')::uuid FOR UPDATE;
 IF NOT FOUND OR a.status<>'ACTIVE'OR a.dpd<>0 THEN RAISE EXCEPTION 'Term-reduction prepayment requires a current active account';END IF;
 IF amt<=0 OR amt>=a.principal_outstanding THEN RAISE EXCEPTION 'Use settlement for a full payoff';END IF;
 IF EXISTS(SELECT 1 FROM loan_account.instalments WHERE account_id=a.id AND schedule_version=a.current_schedule_version AND due_date<=(p->>'effectiveDate')::date AND status<>'PAID'AND(principal_due+interest_due+fee_due+penalty_due)-(principal_paid+interest_paid+fee_paid+penalty_paid)>0.005)THEN RAISE EXCEPTION 'Due amounts must be cleared before term-reduction prepayment';END IF;
 IF EXISTS(SELECT 1 FROM loan_account.repayments WHERE wallet_transaction_id=p->>'walletTransactionId')THEN RAISE EXCEPTION 'Wallet transaction already recorded';END IF;
 new_principal:=a.principal_outstanding-amt;
 SELECT coalesce(sum((x->>'principal')::numeric+(x->>'balloon')::numeric),0),coalesce(sum((x->>'interest')::numeric),0),count(*)::integer
 INTO calculated_principal,new_interest,new_term FROM jsonb_array_elements(p->'schedule')x;
 SELECT count(*)::integer INTO old_term FROM loan_account.instalments WHERE account_id=a.id AND schedule_version=a.current_schedule_version AND status<>'PAID';
 IF abs(calculated_principal-new_principal)>0.005 THEN RAISE EXCEPTION 'Replacement schedule principal does not equal post-prepayment principal';END IF;
 IF new_term>=old_term THEN RAISE EXCEPTION 'Replacement schedule must reduce the remaining term';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'schedule')x WHERE(x->>'dueDate')::date<=(p->>'effectiveDate')::date)THEN RAISE EXCEPTION 'Replacement schedule due dates must follow the prepayment date';END IF;
 new_version:=a.current_schedule_version+1;interest_rebate:=greatest(0,a.interest_outstanding-new_interest);
 INSERT INTO loan_account.repayments(id,account_id,source,wallet_transaction_id,amount,allocated_amount,unallocated_amount,effective_date,business_date,pre_dpd,post_dpd,policy_snapshot,created_by)
 VALUES(pay,a.id,'PREPAYMENT',p->>'walletTransactionId',amt,amt,0,(p->>'effectiveDate')::date,(p->>'businessDate')::date,0,0,jsonb_build_object('method','REDUCE_TERM','calculationId',p->>'calculationId'),c->>'actor');
 INSERT INTO loan_account.repayment_allocations(repayment_id,account_id,sequence,component,amount)VALUES(pay,a.id,1,'PRINCIPAL',amt);
 UPDATE loan_account.instalments SET status='RESTRUCTURED',superseded_at=CURRENT_TIMESTAMP WHERE account_id=a.id AND schedule_version=a.current_schedule_version AND status<>'PAID';
 FOR line IN SELECT value FROM jsonb_array_elements(p->'schedule')LOOP INSERT INTO loan_account.instalments(account_id,instalment_number,due_date,status,principal_due,interest_due,schedule_version,schedule_source)
 VALUES(a.id,(line->>'instalmentNumber')::integer,(line->>'dueDate')::date,'SCHEDULED',(line->>'principal')::numeric+(line->>'balloon')::numeric,(line->>'interest')::numeric,new_version,'PREPAYMENT');END LOOP;
 UPDATE loan_account.accounts SET principal_outstanding=new_principal,interest_outstanding=new_interest,current_schedule_version=new_version,latest_calculation_snapshot=p->'calculationSnapshot',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=a.id;
 INSERT INTO loan_account.prepayments(id,account_id,repayment_id,calculation_id,amount,previous_schedule_version,new_schedule_version,previous_term,new_term,previous_interest_outstanding,new_interest_outstanding,effective_date,business_date,calculation_snapshot,created_by)
 VALUES(pre,a.id,pay,(p->>'calculationId')::uuid,amt,a.current_schedule_version,new_version,old_term,new_term,a.interest_outstanding,new_interest,(p->>'effectiveDate')::date,(p->>'businessDate')::date,p->'calculationSnapshot',c->>'actor');
 INSERT INTO loan_account.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
 VALUES('PrepaymentApplied.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,a.country_code,a.financing_bank_id,a.currency,'LOAN_ACCOUNT',a.id,jsonb_build_object('loanAccountId',a.id,'prepaymentId',pre,'repaymentId',pay,'amount',amt,'previousTerm',old_term,'newTerm',new_term,'scheduleVersion',new_version,'interestRebate',interest_rebate)),
 ('ScheduleCommitted.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k||':schedule',a.country_code,a.financing_bank_id,a.currency,'LOAN_ACCOUNT',a.id,jsonb_build_object('loanAccountId',a.id,'scheduleVersion',new_version,'source','PREPAYMENT','calculationId',p->>'calculationId'));
 PERFORM loan_account.emit_accounting_instruction(a.id,'PRINCIPAL_PREPAYMENT',(p->>'businessDate')::date,corr,k,jsonb_build_object('repaymentId',pay,'walletTransactionId',p->>'walletTransactionId','principal',amt,'interestRebate',interest_rebate,'newPrincipalOutstanding',new_principal));
 resp:=jsonb_build_object('loanAccountId',a.id,'prepaymentId',pre,'repaymentId',pay,'amount',amt,'principalOutstanding',new_principal,'previousTerm',old_term,'newTerm',new_term,'scheduleVersion',new_version,'interestRebate',interest_rebate,'correlationId',corr,'duplicate',false);
 INSERT INTO loan_account.command_receipts VALUES('TERM_PREPAYMENT',k,h,resp,CURRENT_TIMESTAMP);RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_account.issue_settlement_quote(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE a loan_account.accounts%ROWTYPE;k varchar:=c->>'idempotencyKey';h char(64):=encode(digest(p::text,'sha256'),'hex');receipt loan_account.command_receipts%ROWTYPE;
 corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());q uuid:=gen_random_uuid();fee numeric:=(p->>'earlySettlementFee')::numeric;rebate numeric:=(p->>'interestRebate')::numeric;
 waiver numeric:=(p->>'waiverAmount')::numeric;unallocated numeric:=(p->>'confirmedUnallocatedFunds')::numeric;amount numeric;components jsonb;resp jsonb;prior_status varchar;
BEGIN
 IF k IS NULL THEN RAISE EXCEPTION 'Idempotency key is required';END IF;PERFORM pg_advisory_xact_lock(hashtextextended('SETTLEMENT_QUOTE:'||k,0));
 SELECT * INTO receipt FROM loan_account.command_receipts WHERE command_name='SETTLEMENT_QUOTE'AND idempotency_key=k;
 IF FOUND THEN IF receipt.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT receipt.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO a FROM loan_account.accounts WHERE id=(p->>'accountId')::uuid FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Account was not found';END IF;
 UPDATE loan_account.settlement_quotes SET status='EXPIRED'WHERE account_id=a.id AND status='ISSUED'AND valid_until<=CURRENT_TIMESTAMP;
 IF a.status='SETTLEMENT_PENDING'AND NOT EXISTS(SELECT 1 FROM loan_account.settlement_quotes WHERE account_id=a.id AND status='ISSUED')THEN UPDATE loan_account.accounts SET status=CASE WHEN a.dpd>0 THEN'DELINQUENT'ELSE'ACTIVE'END WHERE id=a.id; a.status:=CASE WHEN a.dpd>0 THEN'DELINQUENT'ELSE'ACTIVE'END;END IF;
 IF a.status NOT IN('ACTIVE','DELINQUENT')THEN RAISE EXCEPTION 'Account is not eligible for settlement quote';END IF;
 IF EXISTS(SELECT 1 FROM loan_account.settlement_quotes WHERE account_id=a.id AND status='ISSUED')THEN RAISE EXCEPTION 'An active settlement quote already exists';END IF;
 IF fee<0 OR rebate<0 OR waiver<0 OR unallocated<0 THEN RAISE EXCEPTION 'Settlement adjustments cannot be negative';END IF;
 IF waiver>0 AND nullif(trim(p->>'approvalReference'),'')IS NULL THEN RAISE EXCEPTION 'Waiver approval reference is required';END IF;
 IF rebate+waiver+unallocated>a.interest_outstanding+a.fee_outstanding+a.penalty_outstanding+fee THEN RAISE EXCEPTION 'Settlement reductions may not discount principal in this version';END IF;
 IF (p->>'validUntil')::timestamptz<=CURRENT_TIMESTAMP THEN RAISE EXCEPTION 'Settlement quote expiry must be in the future';END IF;
 amount:=a.principal_outstanding+a.interest_outstanding+a.fee_outstanding+a.penalty_outstanding+fee-rebate-waiver-unallocated;
 components:=jsonb_build_object('principal',a.principal_outstanding,'interest',a.interest_outstanding,'fees',a.fee_outstanding,'penalties',a.penalty_outstanding,'earlySettlementFee',fee,'interestRebate',rebate,'waiver',waiver,'confirmedUnallocatedFunds',unallocated,'quoteAmount',amount);
 prior_status:=a.status;INSERT INTO loan_account.settlement_quotes(id,account_id,status,previous_account_status,components,quote_amount,valid_until,policy_snapshot,approval_reference,issued_by,business_date)
 VALUES(q,a.id,'ISSUED',prior_status,components,amount,(p->>'validUntil')::timestamptz,p->'policySnapshot',p->>'approvalReference',c->>'actor',(p->>'businessDate')::date);
 UPDATE loan_account.accounts SET status='SETTLEMENT_PENDING',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=a.id;
 INSERT INTO loan_account.account_history(account_id,from_status,to_status,action,actor,business_date,correlation_id)VALUES(a.id,prior_status,'SETTLEMENT_PENDING','ISSUE_SETTLEMENT_QUOTE',c->>'actor',(p->>'businessDate')::date,corr);
 INSERT INTO loan_account.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
 VALUES('SettlementQuoteIssued.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,a.country_code,a.financing_bank_id,a.currency,'LOAN_ACCOUNT',a.id,jsonb_build_object('loanAccountId',a.id,'quoteId',q,'components',components,'validUntil',p->>'validUntil','policy',p->'policySnapshot'));
 resp:=jsonb_build_object('loanAccountId',a.id,'quoteId',q,'status','ISSUED','components',components,'quoteAmount',amount,'validUntil',p->>'validUntil','correlationId',corr,'duplicate',false);
 INSERT INTO loan_account.command_receipts VALUES('SETTLEMENT_QUOTE',k,h,resp,CURRENT_TIMESTAMP);RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_account.complete_settlement(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE a loan_account.accounts%ROWTYPE;q loan_account.settlement_quotes%ROWTYPE;k varchar:=c->>'idempotencyKey';h char(64):=encode(digest(p::text,'sha256'),'hex');receipt loan_account.command_receipts%ROWTYPE;
 corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());pay uuid:=gen_random_uuid();amt numeric:=(p->>'amount')::numeric;resp jsonb;seq integer:=0;component text;component_amount numeric;
BEGIN
 IF k IS NULL THEN RAISE EXCEPTION 'Idempotency key is required';END IF;PERFORM pg_advisory_xact_lock(hashtextextended('COMPLETE_SETTLEMENT:'||k,0));
 SELECT * INTO receipt FROM loan_account.command_receipts WHERE command_name='COMPLETE_SETTLEMENT'AND idempotency_key=k;
 IF FOUND THEN IF receipt.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT receipt.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO a FROM loan_account.accounts WHERE id=(p->>'accountId')::uuid FOR UPDATE;SELECT * INTO q FROM loan_account.settlement_quotes WHERE id=(p->>'quoteId')::uuid AND account_id=a.id FOR UPDATE;
 IF NOT FOUND OR q.status<>'ISSUED'OR a.status<>'SETTLEMENT_PENDING'THEN RAISE EXCEPTION 'Settlement quote is not available';END IF;
 IF q.valid_until<=CURRENT_TIMESTAMP THEN RAISE EXCEPTION 'Settlement quote has expired';END IF;
 IF abs(amt-q.quote_amount)>0.005 THEN RAISE EXCEPTION 'Settlement amount does not match the quote';END IF;
 IF EXISTS(SELECT 1 FROM loan_account.repayments WHERE wallet_transaction_id=p->>'walletTransactionId')THEN RAISE EXCEPTION 'Wallet transaction already recorded';END IF;
 INSERT INTO loan_account.repayments(id,account_id,source,wallet_transaction_id,amount,allocated_amount,unallocated_amount,effective_date,business_date,pre_dpd,post_dpd,policy_snapshot,created_by)
 VALUES(pay,a.id,'SETTLEMENT',p->>'walletTransactionId',amt,amt,0,(p->>'effectiveDate')::date,(p->>'businessDate')::date,a.dpd,0,q.components||jsonb_build_object('settlementQuoteId',q.id),c->>'actor');
 FOR component,component_amount IN SELECT * FROM(VALUES('PRINCIPAL',(q.components->>'principal')::numeric),('INTEREST',greatest(0,(q.components->>'interest')::numeric-(q.components->>'interestRebate')::numeric)),('FEE',greatest(0,(q.components->>'fees')::numeric+(q.components->>'earlySettlementFee')::numeric-(q.components->>'waiver')::numeric)),('PENALTY',(q.components->>'penalties')::numeric))x LOOP IF component_amount>0 THEN seq:=seq+1;INSERT INTO loan_account.repayment_allocations(repayment_id,account_id,sequence,component,amount)VALUES(pay,a.id,seq,component,component_amount);END IF;END LOOP;
 UPDATE loan_account.instalments SET principal_paid=principal_due,interest_paid=interest_due,fee_paid=fee_due,penalty_paid=penalty_due,status='PAID',paid_at=CURRENT_TIMESTAMP WHERE account_id=a.id AND schedule_version=a.current_schedule_version AND status<>'PAID';
 UPDATE loan_account.charges SET status=CASE WHEN(q.components->>'waiver')::numeric>0 THEN'WAIVED'ELSE'PAID'END,paid_amount=CASE WHEN(q.components->>'waiver')::numeric>0 THEN paid_amount ELSE amount END WHERE account_id=a.id AND status IN('DUE','PARTIALLY_PAID');
 UPDATE loan_account.accounts SET principal_outstanding=0,interest_outstanding=0,fee_outstanding=0,penalty_outstanding=0,dpd=0,oldest_unpaid_due_date=NULL,status='SETTLED',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=a.id;
 UPDATE loan_account.settlement_quotes SET status='COMPLETED',wallet_transaction_id=p->>'walletTransactionId',completed_by=c->>'actor',completed_at=CURRENT_TIMESTAMP WHERE id=q.id;
 INSERT INTO loan_account.account_history(account_id,from_status,to_status,action,actor,business_date,correlation_id)VALUES(a.id,'SETTLEMENT_PENDING','SETTLED','COMPLETE_SETTLEMENT',c->>'actor',(p->>'businessDate')::date,corr);
 INSERT INTO loan_account.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
 VALUES('SettlementCompleted.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,a.country_code,a.financing_bank_id,a.currency,'LOAN_ACCOUNT',a.id,jsonb_build_object('loanAccountId',a.id,'quoteId',q.id,'repaymentId',pay,'walletTransactionId',p->>'walletTransactionId','amount',amt,'components',q.components));
 PERFORM loan_account.emit_accounting_instruction(a.id,'LOAN_SETTLEMENT',(p->>'businessDate')::date,corr,k,jsonb_build_object('settlementQuoteId',q.id,'repaymentId',pay,'walletTransactionId',p->>'walletTransactionId','cashReceived',amt,'components',q.components));
 resp:=jsonb_build_object('loanAccountId',a.id,'quoteId',q.id,'repaymentId',pay,'status','SETTLED','amount',amt,'correlationId',corr,'duplicate',false);
 INSERT INTO loan_account.command_receipts VALUES('COMPLETE_SETTLEMENT',k,h,resp,CURRENT_TIMESTAMP);RETURN QUERY SELECT resp;
END $$;

COMMIT;
