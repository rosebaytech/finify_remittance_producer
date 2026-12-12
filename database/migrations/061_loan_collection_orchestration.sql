BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS loan_collection;

CREATE TABLE loan_collection.policy_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(80) NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  status varchar(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE','REJECTED','RETIRED')),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  financing_bank_id uuid NOT NULL,
  product_version_id uuid NULL,
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  effective_from date NOT NULL,
  effective_to date NULL,
  created_by varchar(120) NOT NULL,
  submitted_by varchar(120) NULL,
  approved_by varchar(120) NULL,
  activated_by varchar(120) NULL,
  retired_by varchar(120) NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at timestamptz NULL,
  approved_at timestamptz NULL,
  activated_at timestamptz NULL,
  retired_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  UNIQUE(code,version)
);

CREATE UNIQUE INDEX collection_policy_one_active_scope
  ON loan_collection.policy_versions(code,country_code,financing_bank_id,coalesce(product_version_id,'00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status='ACTIVE';

CREATE TABLE loan_collection.policy_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_version_id uuid NOT NULL REFERENCES loan_collection.policy_versions(id),
  from_status varchar(20) NULL,
  to_status varchar(20) NOT NULL,
  action varchar(30) NOT NULL,
  actor varchar(120) NOT NULL,
  reason varchar(500) NULL,
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE loan_collection.mandates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  customer_id varchar(100) NOT NULL,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  financing_bank_id uuid NOT NULL,
  channel varchar(30) NOT NULL CHECK (channel IN ('WALLET_AUTO_DEBIT','BANK_DEBIT','CARD','MOBILE_MONEY')),
  wallet_or_account_ref varchar(200) NOT NULL,
  scope varchar(20) NOT NULL CHECK (scope IN ('CURRENT_LOAN','ALL_CUSTOMER_LOANS')),
  status varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED','EXPIRED')),
  consent_reference varchar(200) NOT NULL,
  consent_snapshot jsonb NOT NULL CHECK (jsonb_typeof(consent_snapshot)='object'),
  max_debit_amount numeric(28,8) NULL CHECK (max_debit_amount IS NULL OR max_debit_amount > 0),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NULL,
  consented_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  revoked_by varchar(120) NULL,
  revocation_reason varchar(500) NULL,
  created_by varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (valid_until IS NULL OR valid_until > valid_from),
  UNIQUE(consent_reference)
);

CREATE UNIQUE INDEX collection_one_active_mandate
  ON loan_collection.mandates(account_id,channel) WHERE status='ACTIVE';

CREATE TABLE loan_collection.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  instalment_id uuid NULL,
  mandate_id uuid NOT NULL REFERENCES loan_collection.mandates(id),
  policy_version_id uuid NOT NULL REFERENCES loan_collection.policy_versions(id),
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  retry_of uuid NULL REFERENCES loan_collection.attempts(id),
  trigger_type varchar(30) NOT NULL CHECK (trigger_type IN ('DUE_DATE','DPD_BAND','MANUAL','PROMISE_TO_PAY','RECOVERY')),
  status varchar(40) NOT NULL CHECK (status IN (
    'SCHEDULED','SUBMITTED','PROCESSING','SUCCEEDED','FAILED','STATUS_UNKNOWN','CANCELLED',
    'POSTED_TO_SERVICING','RECONCILIATION_REQUIRED'
  )),
  amount numeric(28,8) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  dpd_at_attempt integer NOT NULL CHECK (dpd_at_attempt >= 0),
  scheduled_for timestamptz NOT NULL,
  provider varchar(80) NULL,
  provider_reference varchar(200) NULL,
  wallet_transaction_id varchar(200) NULL,
  failure_code varchar(80) NULL,
  failure_reason varchar(500) NULL,
  balance_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  policy_snapshot jsonb NOT NULL,
  servicing_response jsonb NULL,
  business_date date NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  created_by varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at timestamptz NULL,
  completed_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(account_id,attempt_number),
  UNIQUE(wallet_transaction_id)
);

CREATE INDEX collection_attempt_due_queue ON loan_collection.attempts(status,scheduled_for);
CREATE INDEX collection_attempt_account_timeline ON loan_collection.attempts(account_id,created_at,id);

CREATE TABLE loan_collection.attempt_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES loan_collection.attempts(id),
  from_status varchar(40) NULL,
  to_status varchar(40) NOT NULL,
  action varchar(60) NOT NULL,
  actor varchar(120) NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  correlation_id uuid NOT NULL
);

CREATE TABLE loan_collection.reconciliation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES loan_collection.attempts(id),
  account_id uuid NOT NULL,
  status varchar(30) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED','MANUAL_ACTION_REQUIRED','CANCELLED')),
  discrepancy_type varchar(40) NOT NULL CHECK (discrepancy_type IN (
    'PROVIDER_SUCCESS_SERVICING_FAILED','AMOUNT_MISMATCH','DUPLICATE_PROVIDER_REFERENCE',
    'STATUS_UNKNOWN','CALLBACK_MISSING','OVER_COLLECTION','UNDER_COLLECTION','OTHER'
  )),
  expected_amount numeric(28,8) NOT NULL CHECK (expected_amount >= 0),
  observed_amount numeric(28,8) NULL CHECK (observed_amount IS NULL OR observed_amount >= 0),
  provider_reference varchar(200) NULL,
  wallet_transaction_id varchar(200) NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolution varchar(500) NULL,
  opened_by varchar(120) NOT NULL,
  assigned_to varchar(120) NULL,
  resolved_by varchar(120) NULL,
  opened_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at timestamptz NULL,
  UNIQUE(attempt_id,status)
);

CREATE TABLE loan_collection.command_receipts (
  command_name varchar(100) NOT NULL,
  idempotency_key varchar(200) NOT NULL,
  request_hash char(64) NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(command_name,idempotency_key)
);

CREATE TABLE loan_collection.outbox_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type varchar(120) NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  producer varchar(100) NOT NULL DEFAULT 'loan-collection-service',
  producer_version varchar(30) NOT NULL DEFAULT '0.1.0',
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  business_date date NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  idempotency_key varchar(200) NOT NULL,
  subject_type varchar(80) NOT NULL,
  subject_id uuid NOT NULL,
  data jsonb NOT NULL,
  published_at timestamptz NULL,
  publish_attempts integer NOT NULL DEFAULT 0
);

CREATE INDEX collection_outbox_unpublished
  ON loan_collection.outbox_events(occurred_at) WHERE published_at IS NULL;

CREATE OR REPLACE FUNCTION loan_collection.create_policy(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey'; h char(64):=encode(digest(p::text,'sha256'),'hex'); old loan_collection.command_receipts%ROWTYPE;
  new_id uuid:=gen_random_uuid(); next_version integer; corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid()); resp jsonb;
BEGIN
 IF nullif(k,'') IS NULL OR nullif(c->>'actor','') IS NULL THEN RAISE EXCEPTION 'Idempotency key and actor are required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_POLICY:'||k,0));
 SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='CREATE_POLICY' AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs'; END IF; RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb; RETURN; END IF;
 IF jsonb_typeof(p->'configuration'->'dpdBands')<>'array' OR jsonb_array_length(p->'configuration'->'dpdBands')=0 THEN RAISE EXCEPTION 'At least one DPD band is required'; END IF;
 SELECT coalesce(max(version),0)+1 INTO next_version FROM loan_collection.policy_versions WHERE code=upper(p->>'code');
 INSERT INTO loan_collection.policy_versions(id,code,version,country_code,financing_bank_id,product_version_id,configuration,effective_from,effective_to,created_by)
 VALUES(new_id,upper(p->>'code'),next_version,upper(p->>'countryCode'),(p->>'financingBankId')::uuid,nullif(p->>'productVersionId','')::uuid,p->'configuration',(p->>'effectiveFrom')::date,nullif(p->>'effectiveTo','')::date,c->>'actor');
 INSERT INTO loan_collection.policy_history(policy_version_id,from_status,to_status,action,actor) VALUES(new_id,NULL,'DRAFT','CREATE',c->>'actor');
 resp:=jsonb_build_object('policyVersionId',new_id,'code',upper(p->>'code'),'version',next_version,'status','DRAFT','correlationId',corr,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('CREATE_POLICY',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,subject_type,subject_id,data)
 VALUES('CollectionPolicyCreated.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,'COLLECTION_POLICY',new_id,resp);
 RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.transition_policy(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey'; h char(64):=encode(digest(p::text,'sha256'),'hex'); old loan_collection.command_receipts%ROWTYPE;
  rec loan_collection.policy_versions%ROWTYPE; action varchar:=upper(p->>'action'); next_status varchar; corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid()); resp jsonb;
BEGIN
 IF nullif(k,'') IS NULL OR nullif(c->>'actor','') IS NULL THEN RAISE EXCEPTION 'Idempotency key and actor are required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_POLICY_TRANSITION:'||k,0));
 SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='TRANSITION_POLICY' AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs'; END IF; RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb; RETURN; END IF;
 SELECT * INTO rec FROM loan_collection.policy_versions WHERE id=(p->>'policyVersionId')::uuid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Collection policy was not found'; END IF;
 next_status:=CASE action WHEN 'SUBMIT' THEN 'SUBMITTED' WHEN 'APPROVE' THEN 'APPROVED' WHEN 'ACTIVATE' THEN 'ACTIVE' WHEN 'REJECT' THEN 'REJECTED' WHEN 'RETIRE' THEN 'RETIRED' END;
 IF next_status IS NULL THEN RAISE EXCEPTION 'Unsupported collection-policy transition'; END IF;
 IF (action='SUBMIT' AND rec.status NOT IN('DRAFT','REJECTED')) OR (action IN('APPROVE','REJECT') AND rec.status<>'SUBMITTED') OR (action='ACTIVATE' AND rec.status<>'APPROVED') OR (action='RETIRE' AND rec.status<>'ACTIVE') THEN RAISE EXCEPTION 'Invalid collection-policy transition from % using %',rec.status,action; END IF;
 IF action='APPROVE' AND c->>'actor' IN(rec.created_by,rec.submitted_by) THEN RAISE EXCEPTION 'Maker and checker must be different actors'; END IF;
 IF action='ACTIVATE' THEN
   UPDATE loan_collection.policy_versions SET status='RETIRED',retired_by=c->>'actor',retired_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
    WHERE code=rec.code AND country_code=rec.country_code AND financing_bank_id=rec.financing_bank_id AND product_version_id IS NOT DISTINCT FROM rec.product_version_id AND status='ACTIVE' AND id<>rec.id;
 END IF;
 UPDATE loan_collection.policy_versions SET status=next_status,
   submitted_by=CASE WHEN action='SUBMIT' THEN c->>'actor' ELSE submitted_by END,
   submitted_at=CASE WHEN action='SUBMIT' THEN CURRENT_TIMESTAMP ELSE submitted_at END,
   approved_by=CASE WHEN action='APPROVE' THEN c->>'actor' ELSE approved_by END,
   approved_at=CASE WHEN action='APPROVE' THEN CURRENT_TIMESTAMP ELSE approved_at END,
   activated_by=CASE WHEN action='ACTIVATE' THEN c->>'actor' ELSE activated_by END,
   activated_at=CASE WHEN action='ACTIVATE' THEN CURRENT_TIMESTAMP ELSE activated_at END,
   retired_by=CASE WHEN action='RETIRE' THEN c->>'actor' ELSE retired_by END,
   retired_at=CASE WHEN action='RETIRE' THEN CURRENT_TIMESTAMP ELSE retired_at END,updated_at=CURRENT_TIMESTAMP WHERE id=rec.id;
 INSERT INTO loan_collection.policy_history(policy_version_id,from_status,to_status,action,actor,reason) VALUES(rec.id,rec.status,next_status,action,c->>'actor',p->>'reason');
 resp:=jsonb_build_object('policyVersionId',rec.id,'code',rec.code,'version',rec.version,'status',next_status,'correlationId',corr,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('TRANSITION_POLICY',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,subject_type,subject_id,data)
 VALUES('CollectionPolicy'||initcap(lower(action))||'d.v1',(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,'COLLECTION_POLICY',rec.id,resp);
 RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.create_mandate(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey'; h char(64):=encode(digest(p::text,'sha256'),'hex'); old loan_collection.command_receipts%ROWTYPE;
  new_id uuid:=gen_random_uuid(); corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid()); resp jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_MANDATE:'||k,0)); SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='CREATE_MANDATE'AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 IF (p->>'validFrom')::timestamptz>CURRENT_TIMESTAMP OR nullif(p->>'consentReference','') IS NULL THEN RAISE EXCEPTION 'A currently valid consent reference is required';END IF;
 INSERT INTO loan_collection.mandates(id,account_id,customer_id,country_code,financing_bank_id,channel,wallet_or_account_ref,scope,consent_reference,consent_snapshot,max_debit_amount,valid_from,valid_until,consented_at,created_by)
 VALUES(new_id,(p->>'accountId')::uuid,p->>'customerId',upper(p->>'countryCode'),(p->>'financingBankId')::uuid,p->>'channel',p->>'walletOrAccountRef',p->>'scope',p->>'consentReference',p->'consentSnapshot',nullif(p->>'maxDebitAmount','')::numeric,(p->>'validFrom')::timestamptz,nullif(p->>'validUntil','')::timestamptz,(p->>'consentedAt')::timestamptz,c->>'actor');
 resp:=jsonb_build_object('mandateId',new_id,'accountId',p->>'accountId','status','ACTIVE','correlationId',corr,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('CREATE_MANDATE',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events VALUES(gen_random_uuid(),'CollectionMandateActivated.v1',1,'loan-collection-service','0.1.0',CURRENT_TIMESTAMP,(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,'COLLECTION_MANDATE',new_id,resp,NULL,0);
 RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.create_attempt(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey'; h char(64):=encode(digest(p::text,'sha256'),'hex'); old loan_collection.command_receipts%ROWTYPE;
  m loan_collection.mandates%ROWTYPE; pol loan_collection.policy_versions%ROWTYPE; new_id uuid:=gen_random_uuid(); num integer; corr uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid()); resp jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_ATTEMPT:'||k,0)); SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='CREATE_ATTEMPT'AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO m FROM loan_collection.mandates WHERE id=(p->>'mandateId')::uuid FOR UPDATE;IF NOT FOUND OR m.status<>'ACTIVE'OR m.account_id<>(p->>'accountId')::uuid OR m.valid_from>CURRENT_TIMESTAMP OR(m.valid_until IS NOT NULL AND m.valid_until<=CURRENT_TIMESTAMP)THEN RAISE EXCEPTION 'An active matching collection mandate is required';END IF;
 SELECT * INTO pol FROM loan_collection.policy_versions WHERE id=(p->>'policyVersionId')::uuid;IF NOT FOUND OR pol.status<>'ACTIVE'THEN RAISE EXCEPTION 'An active collection policy is required';END IF;
 IF m.max_debit_amount IS NOT NULL AND(p->>'amount')::numeric>m.max_debit_amount THEN RAISE EXCEPTION 'Collection amount exceeds the mandate limit';END IF;
 SELECT coalesce(max(attempt_number),0)+1 INTO num FROM loan_collection.attempts WHERE account_id=m.account_id;
 INSERT INTO loan_collection.attempts(id,account_id,instalment_id,mandate_id,policy_version_id,attempt_number,retry_of,trigger_type,status,amount,currency,dpd_at_attempt,scheduled_for,balance_snapshot,policy_snapshot,business_date,correlation_id,causation_id,created_by)
 VALUES(new_id,m.account_id,nullif(p->>'instalmentId','')::uuid,m.id,pol.id,num,nullif(p->>'retryOf','')::uuid,p->>'triggerType','SCHEDULED',(p->>'amount')::numeric,upper(p->>'currency'),(p->>'dpd')::integer,(p->>'scheduledFor')::timestamptz,coalesce(p->'balanceSnapshot','{}'::jsonb),pol.configuration,(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,c->>'actor');
 INSERT INTO loan_collection.attempt_history(attempt_id,from_status,to_status,action,actor,correlation_id)VALUES(new_id,NULL,'SCHEDULED','CREATE',c->>'actor',corr);
 resp:=jsonb_build_object('attemptId',new_id,'accountId',m.account_id,'attemptNumber',num,'status','SCHEDULED','correlationId',corr,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('CREATE_ATTEMPT',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events VALUES(gen_random_uuid(),'CollectionAttemptScheduled.v1',1,'loan-collection-service','0.1.0',CURRENT_TIMESTAMP,(p->>'businessDate')::date,corr,nullif(c->>'causationId','')::uuid,k,'COLLECTION_ATTEMPT',new_id,resp,NULL,0);
 RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.record_attempt_result(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey';h char(64):=encode(digest(p::text,'sha256'),'hex');old loan_collection.command_receipts%ROWTYPE;a loan_collection.attempts%ROWTYPE;
 next_status varchar:=upper(p->>'status');corr uuid;resp jsonb;case_id uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_RESULT:'||k,0));SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='ATTEMPT_RESULT'AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO a FROM loan_collection.attempts WHERE id=(p->>'attemptId')::uuid FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Collection attempt was not found';END IF;corr:=a.correlation_id;
 IF a.status NOT IN('SCHEDULED','SUBMITTED','PROCESSING','STATUS_UNKNOWN')OR next_status NOT IN('SUCCEEDED','FAILED','STATUS_UNKNOWN','CANCELLED')THEN RAISE EXCEPTION 'Invalid collection-attempt result transition';END IF;
 IF next_status='SUCCEEDED'AND(nullif(p->>'walletTransactionId','')IS NULL OR nullif(p->>'providerReference','')IS NULL)THEN RAISE EXCEPTION 'Successful collection requires wallet and provider references';END IF;
 UPDATE loan_collection.attempts SET status=next_status,provider=p->>'provider',provider_reference=p->>'providerReference',wallet_transaction_id=p->>'walletTransactionId',failure_code=p->>'failureCode',failure_reason=p->>'failureReason',balance_snapshot=coalesce(p->'balanceSnapshot',balance_snapshot),completed_at=CASE WHEN next_status IN('SUCCEEDED','FAILED','CANCELLED')THEN CURRENT_TIMESTAMP ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=a.id;
 INSERT INTO loan_collection.attempt_history(attempt_id,from_status,to_status,action,actor,detail,correlation_id)VALUES(a.id,a.status,next_status,'PROVIDER_RESULT',c->>'actor',p,corr);
 IF next_status='STATUS_UNKNOWN'THEN INSERT INTO loan_collection.reconciliation_cases(id,attempt_id,account_id,discrepancy_type,expected_amount,provider_reference,wallet_transaction_id,detail,opened_by)VALUES(gen_random_uuid(),a.id,a.account_id,'STATUS_UNKNOWN',a.amount,p->>'providerReference',p->>'walletTransactionId',p,c->>'actor')RETURNING id INTO case_id;END IF;
 resp:=jsonb_build_object('attemptId',a.id,'accountId',a.account_id,'status',next_status,'amount',a.amount,'walletTransactionId',p->>'walletTransactionId','reconciliationCaseId',case_id,'correlationId',corr,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('ATTEMPT_RESULT',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events VALUES(gen_random_uuid(),'CollectionAttempt'||initcap(lower(next_status))||'.v1',1,'loan-collection-service','0.1.0',CURRENT_TIMESTAMP,(p->>'businessDate')::date,corr,a.causation_id,k,'COLLECTION_ATTEMPT',a.id,resp,NULL,0);
 RETURN QUERY SELECT resp;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.record_servicing_posting(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE k varchar:=c->>'idempotencyKey';h char(64):=encode(digest(p::text,'sha256'),'hex');old loan_collection.command_receipts%ROWTYPE;a loan_collection.attempts%ROWTYPE;
 next_status varchar;case_id uuid;resp jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('COLLECTION_POSTING:'||k,0));SELECT * INTO old FROM loan_collection.command_receipts WHERE command_name='SERVICING_POSTING'AND idempotency_key=k;
 IF FOUND THEN IF old.request_hash<>h THEN RAISE EXCEPTION 'Idempotency key reused with different inputs';END IF;RETURN QUERY SELECT old.response||'{"duplicate":true}'::jsonb;RETURN;END IF;
 SELECT * INTO a FROM loan_collection.attempts WHERE id=(p->>'attemptId')::uuid FOR UPDATE;IF NOT FOUND OR a.status NOT IN('SUCCEEDED','RECONCILIATION_REQUIRED')THEN RAISE EXCEPTION 'Successful provider collection is required before servicing posting';END IF;
 next_status:=CASE WHEN(p->>'posted')::boolean THEN'POSTED_TO_SERVICING'ELSE'RECONCILIATION_REQUIRED'END;
 UPDATE loan_collection.attempts SET status=next_status,servicing_response=p->'servicingResponse',failure_reason=CASE WHEN next_status='RECONCILIATION_REQUIRED'THEN p->>'failureReason'ELSE failure_reason END,updated_at=CURRENT_TIMESTAMP WHERE id=a.id;
 INSERT INTO loan_collection.attempt_history(attempt_id,from_status,to_status,action,actor,detail,correlation_id)VALUES(a.id,a.status,next_status,'SERVICING_POSTING',c->>'actor',p,a.correlation_id);
 IF next_status='RECONCILIATION_REQUIRED'AND NOT EXISTS(SELECT 1 FROM loan_collection.reconciliation_cases WHERE attempt_id=a.id AND status IN('OPEN','INVESTIGATING','MANUAL_ACTION_REQUIRED'))THEN INSERT INTO loan_collection.reconciliation_cases(id,attempt_id,account_id,discrepancy_type,expected_amount,observed_amount,provider_reference,wallet_transaction_id,detail,opened_by)VALUES(gen_random_uuid(),a.id,a.account_id,'PROVIDER_SUCCESS_SERVICING_FAILED',a.amount,a.amount,a.provider_reference,a.wallet_transaction_id,p,c->>'actor')RETURNING id INTO case_id;END IF;
 resp:=jsonb_build_object('attemptId',a.id,'accountId',a.account_id,'status',next_status,'reconciliationCaseId',case_id,'correlationId',a.correlation_id,'duplicate',false);
 INSERT INTO loan_collection.command_receipts VALUES('SERVICING_POSTING',k,h,resp,CURRENT_TIMESTAMP);
 INSERT INTO loan_collection.outbox_events VALUES(gen_random_uuid(),CASE WHEN next_status='POSTED_TO_SERVICING'THEN'CollectionPostedToServicing.v1'ELSE'CollectionReconciliationRequired.v1'END,1,'loan-collection-service','0.1.0',CURRENT_TIMESTAMP,a.business_date,a.correlation_id,a.causation_id,k,'COLLECTION_ATTEMPT',a.id,resp,NULL,0);
 RETURN QUERY SELECT resp;
END $$;

REVOKE ALL ON SCHEMA loan_collection FROM PUBLIC;
COMMIT;
