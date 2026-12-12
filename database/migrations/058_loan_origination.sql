BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS loan_origination;

CREATE TABLE loan_origination.applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_number varchar(40) NOT NULL UNIQUE,
  customer_id varchar(100) NOT NULL,
  product_version_id uuid NOT NULL,
  product_code varchar(100) NOT NULL,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  requested_amount numeric(28,8) NOT NULL CHECK (requested_amount > 0),
  channel varchar(20) NOT NULL CHECK (channel IN ('APP','USSD','WEB','API','AGENT')),
  status varchar(40) NOT NULL CHECK (status IN (
    'DRAFT','SUBMITTED','UNDER_REVIEW','MORE_INFORMATION_REQUIRED','APPROVED','REJECTED','CANCELLED',
    'OFFERED','ACCEPTED','DECLINED','EXPIRED','ACCOUNT_CREATION_PENDING','COMPLETED'
  )),
  date_of_birth date NOT NULL,
  age_years integer NOT NULL CHECK (age_years >= 0),
  mobile_hash char(64) NOT NULL,
  national_id_hash char(64) NOT NULL,
  masked_mobile varchar(40) NOT NULL,
  masked_national_id varchar(40) NOT NULL,
  product_snapshot jsonb NOT NULL,
  business_date date NOT NULL,
  submitted_business_date date NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  created_by varchar(120) NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX application_customer_history ON loan_origination.applications(customer_id,created_at);
CREATE INDEX application_mobile_history ON loan_origination.applications(mobile_hash,business_date);
CREATE INDEX application_nin_history ON loan_origination.applications(national_id_hash,business_date);
CREATE INDEX application_correlation ON loan_origination.applications(correlation_id,created_at);

CREATE TABLE loan_origination.application_risk_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_origination.applications(id),
  code varchar(80) NOT NULL,
  value jsonb NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(application_id,code)
);

CREATE TABLE loan_origination.application_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_origination.applications(id),
  from_status varchar(40) NULL,
  to_status varchar(40) NOT NULL,
  action varchar(80) NOT NULL,
  actor varchar(120) NOT NULL,
  reason text NULL,
  business_date date NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL
);

CREATE INDEX application_history_timeline ON loan_origination.application_history(application_id,occurred_at,id);

CREATE TABLE loan_origination.credit_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_origination.applications(id),
  credit_execution_id uuid NOT NULL UNIQUE,
  outcome varchar(40) NOT NULL,
  policy_code varchar(100) NULL,
  policy_version integer NULL,
  decision_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE loan_origination.bank_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_origination.applications(id),
  financing_bank_id uuid NOT NULL,
  product_version_id uuid NOT NULL,
  rank integer NOT NULL CHECK (rank > 0),
  eligible boolean NOT NULL,
  reason_codes jsonb NOT NULL DEFAULT '[]'::jsonb,
  evaluated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(application_id,financing_bank_id,product_version_id)
);

CREATE TABLE loan_origination.offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES loan_origination.applications(id),
  status varchar(20) NOT NULL CHECK (status IN ('OFFERED','ACCEPTED','DECLINED','EXPIRED','CANCELLED')),
  financing_bank_id uuid NOT NULL,
  product_version_id uuid NOT NULL,
  calculation_id uuid NOT NULL,
  approved_amount numeric(28,8) NOT NULL CHECK (approved_amount > 0),
  currency char(3) NOT NULL,
  collateral_conditions jsonb NOT NULL,
  wallet_routing jsonb NOT NULL,
  calculation_snapshot jsonb NOT NULL,
  product_snapshot jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz NULL,
  created_by varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX application_offers ON loan_origination.offers(application_id,created_at);

CREATE TABLE loan_origination.command_receipts (
  command_name varchar(100) NOT NULL,
  idempotency_key varchar(200) NOT NULL,
  request_hash char(64) NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(command_name,idempotency_key)
);

CREATE TABLE loan_origination.outbox_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type varchar(120) NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  producer varchar(100) NOT NULL DEFAULT 'loan-origination-service',
  producer_version varchar(30) NOT NULL DEFAULT '0.1.0',
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  business_date date NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid NULL,
  idempotency_key varchar(200) NOT NULL,
  country_code char(2) NOT NULL,
  financing_bank_id uuid NULL,
  currency char(3) NOT NULL,
  subject_type varchar(80) NOT NULL,
  subject_id uuid NOT NULL,
  data jsonb NOT NULL,
  published_at timestamptz NULL,
  publish_attempts integer NOT NULL DEFAULT 0
);

CREATE INDEX origination_outbox_unpublished ON loan_origination.outbox_events(occurred_at) WHERE published_at IS NULL;

CREATE OR REPLACE FUNCTION loan_origination.create_application(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_key varchar := nullif(trim(p_context->>'idempotencyKey'),'');
  v_hash char(64) := encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE;
  v_id uuid := gen_random_uuid();
  v_number varchar := 'APP-' || upper(substr(replace(v_id::text,'-',''),1,12));
  v_correlation uuid := coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid := nullif(p_context->>'causationId','')::uuid;
  v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('CREATE_APPLICATION:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='CREATE_APPLICATION' AND idempotency_key=v_key;
  IF FOUND THEN
    IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF;
    RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN;
  END IF;
  INSERT INTO loan_origination.applications(
    id,application_number,customer_id,product_version_id,product_code,country_code,currency,requested_amount,
    channel,status,date_of_birth,age_years,mobile_hash,national_id_hash,masked_mobile,masked_national_id,
    product_snapshot,business_date,correlation_id,causation_id,created_by
  ) VALUES(
    v_id,v_number,p_payload->>'customerId',(p_payload->>'productVersionId')::uuid,p_payload->'productSnapshot'->>'productCode',
    upper(p_payload->>'countryCode'),upper(p_payload->>'currency'),(p_payload->>'requestedAmount')::numeric,
    p_payload->>'channel','DRAFT',(p_payload->>'dateOfBirth')::date,(p_payload->>'ageYears')::integer,
    p_payload->>'mobileHash',p_payload->>'nationalIdHash',p_payload->>'maskedMobile',p_payload->>'maskedNationalId',
    p_payload->'productSnapshot',(p_payload->>'businessDate')::date,v_correlation,v_causation,p_context->>'actor'
  );
  INSERT INTO loan_origination.application_history(application_id,to_status,action,actor,business_date,correlation_id,causation_id)
  VALUES(v_id,'DRAFT','CREATE',p_context->>'actor',(p_payload->>'businessDate')::date,v_correlation,v_causation);
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,currency,subject_type,subject_id,data)
  VALUES('LoanApplicationCreated.v1',(p_payload->>'businessDate')::date,v_correlation,v_causation,v_key,upper(p_payload->>'countryCode'),upper(p_payload->>'currency'),'LOAN_APPLICATION',v_id,
    jsonb_build_object('applicationId',v_id,'applicationNumber',v_number,'customerId',p_payload->>'customerId','productVersionId',p_payload->>'productVersionId'));
  v_response:=jsonb_build_object('applicationId',v_id,'applicationNumber',v_number,'status','DRAFT','correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('CREATE_APPLICATION',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

CREATE OR REPLACE FUNCTION loan_origination.submit_application(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_app loan_origination.applications%ROWTYPE;
  v_key varchar := nullif(trim(p_context->>'idempotencyKey'),'');
  v_hash char(64) := encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE;
  v_correlation uuid := coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid := nullif(p_context->>'causationId','')::uuid;
  v_same_nin boolean; v_same_mobile boolean; v_today integer; v_30 integer; v_signals jsonb; v_response jsonb;
  v_business_date date := (p_payload->>'businessDate')::date;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('SUBMIT_APPLICATION:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='SUBMIT_APPLICATION' AND idempotency_key=v_key;
  IF FOUND THEN IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF; RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN; END IF;
  SELECT * INTO v_app FROM loan_origination.applications WHERE id=(p_payload->>'applicationId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application was not found'; END IF;
  IF v_app.status<>'DRAFT' THEN RAISE EXCEPTION 'Only a draft application may be submitted'; END IF;
  SELECT exists(SELECT 1 FROM loan_origination.applications a WHERE a.id<>v_app.id AND a.national_id_hash=v_app.national_id_hash AND a.mobile_hash<>v_app.mobile_hash) INTO v_same_nin;
  SELECT exists(SELECT 1 FROM loan_origination.applications a WHERE a.id<>v_app.id AND a.mobile_hash=v_app.mobile_hash AND a.national_id_hash<>v_app.national_id_hash) INTO v_same_mobile;
  SELECT 1+count(*)::integer INTO v_today FROM loan_origination.applications a WHERE a.id<>v_app.id AND a.national_id_hash=v_app.national_id_hash AND coalesce(a.submitted_business_date,a.business_date)=v_business_date;
  SELECT 1+count(*)::integer INTO v_30 FROM loan_origination.applications a WHERE a.id<>v_app.id AND a.national_id_hash=v_app.national_id_hash AND coalesce(a.submitted_business_date,a.business_date) BETWEEN v_business_date-29 AND v_business_date;
  v_signals:=jsonb_build_object('SAME_NIN_DIFFERENT_MOBILE',v_same_nin,'SAME_MOBILE_DIFFERENT_NIN',v_same_mobile,'APPLICATIONS_TODAY',v_today,'APPLICATIONS_30_DAYS',v_30);
  INSERT INTO loan_origination.application_risk_signals(application_id,code,value)
  SELECT v_app.id,key,value FROM jsonb_each(v_signals);
  INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,business_date,correlation_id,causation_id)
  VALUES(v_app.id,'DRAFT','SUBMITTED','SUBMIT',p_context->>'actor',v_business_date,v_correlation,v_causation),
        (v_app.id,'SUBMITTED','UNDER_REVIEW','BEGIN_REVIEW','SYSTEM',v_business_date,v_correlation,v_causation);
  UPDATE loan_origination.applications SET status='UNDER_REVIEW',submitted_business_date=v_business_date,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,currency,subject_type,subject_id,data)
  VALUES('LoanApplicationSubmitted.v1',v_business_date,v_correlation,v_causation,v_key,v_app.country_code,v_app.currency,'LOAN_APPLICATION',v_app.id,
    jsonb_build_object('applicationId',v_app.id,'productVersionId',v_app.product_version_id,'signals',v_signals));
  v_response:=jsonb_build_object('applicationId',v_app.id,'status','UNDER_REVIEW','correlationId',v_correlation,'signals',v_signals,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('SUBMIT_APPLICATION',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

CREATE OR REPLACE FUNCTION loan_origination.record_credit_decision(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_app loan_origination.applications%ROWTYPE; v_decision jsonb:=p_payload->'decision'; v_outcome varchar; v_status varchar;
  v_key varchar:=nullif(trim(p_context->>'idempotencyKey'),''); v_hash char(64):=encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE; v_correlation uuid:=coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid:=nullif(p_context->>'causationId','')::uuid; v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('RECORD_CREDIT_DECISION:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='RECORD_CREDIT_DECISION' AND idempotency_key=v_key;
  IF FOUND THEN IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF; RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN; END IF;
  SELECT * INTO v_app FROM loan_origination.applications WHERE id=(p_payload->>'applicationId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application was not found'; END IF;
  IF v_app.status<>'UNDER_REVIEW' THEN RAISE EXCEPTION 'Application must be under review'; END IF;
  v_outcome:=v_decision->>'outcome';
  v_status:=CASE WHEN v_outcome IN ('AUTO_APPROVED','COUNTER_OFFER') THEN 'APPROVED' WHEN v_outcome='REJECTED' THEN 'REJECTED' ELSE 'UNDER_REVIEW' END;
  INSERT INTO loan_origination.credit_decisions(application_id,credit_execution_id,outcome,policy_code,policy_version,decision_snapshot)
  VALUES(v_app.id,(v_decision->>'id')::uuid,v_outcome,v_decision->>'masterRuleCode',nullif(v_decision->>'masterRuleVersion','')::integer,v_decision);
  IF v_status<>v_app.status THEN
    INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,reason,business_date,correlation_id,causation_id)
    VALUES(v_app.id,v_app.status,v_status,'CREDIT_DECISION','credit-rule-service',array_to_string(ARRAY(SELECT jsonb_array_elements_text(coalesce(v_decision->'reasonCodes','[]'::jsonb))),','),v_app.business_date,v_correlation,v_causation);
    UPDATE loan_origination.applications SET status=v_status,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
  END IF;
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,currency,subject_type,subject_id,data)
  VALUES(CASE WHEN v_status='UNDER_REVIEW' THEN 'CreditDecisionManualReviewRequired.v1' ELSE 'CreditDecisionCompleted.v1' END,v_app.business_date,v_correlation,v_causation,v_key,v_app.country_code,v_app.currency,'LOAN_APPLICATION',v_app.id,
    jsonb_build_object('applicationId',v_app.id,'creditExecutionId',v_decision->>'id','outcome',v_outcome,'applicationStatus',v_status));
  v_response:=jsonb_build_object('applicationId',v_app.id,'status',v_status,'creditExecutionId',v_decision->>'id','outcome',v_outcome,'correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('RECORD_CREDIT_DECISION',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

CREATE OR REPLACE FUNCTION loan_origination.create_offer(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_app loan_origination.applications%ROWTYPE; v_offer uuid:=gen_random_uuid();
  v_key varchar:=nullif(trim(p_context->>'idempotencyKey'),''); v_hash char(64):=encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE; v_correlation uuid:=coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid:=nullif(p_context->>'causationId','')::uuid; v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('CREATE_OFFER:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='CREATE_OFFER' AND idempotency_key=v_key;
  IF FOUND THEN IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF; RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN; END IF;
  SELECT * INTO v_app FROM loan_origination.applications WHERE id=(p_payload->>'applicationId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application was not found'; END IF;
  IF v_app.status<>'APPROVED' THEN RAISE EXCEPTION 'Application must be approved'; END IF;
  IF (p_payload->>'approvedAmount')::numeric>v_app.requested_amount THEN RAISE EXCEPTION 'Approved amount may not exceed requested amount'; END IF;
  IF (p_payload->>'expiresAt')::timestamptz<=CURRENT_TIMESTAMP THEN RAISE EXCEPTION 'Offer expiry must be in the future'; END IF;
  INSERT INTO loan_origination.offers(id,application_id,status,financing_bank_id,product_version_id,calculation_id,approved_amount,currency,collateral_conditions,wallet_routing,calculation_snapshot,product_snapshot,expires_at,created_by)
  VALUES(v_offer,v_app.id,'OFFERED',(p_payload->>'financingBankId')::uuid,v_app.product_version_id,(p_payload->>'calculationId')::uuid,(p_payload->>'approvedAmount')::numeric,v_app.currency,p_payload->'collateralConditions',p_payload->'walletRouting',p_payload->'calculationSnapshot',v_app.product_snapshot,(p_payload->>'expiresAt')::timestamptz,p_context->>'actor');
  UPDATE loan_origination.applications SET status='OFFERED',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
  INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,business_date,correlation_id,causation_id)
  VALUES(v_app.id,'APPROVED','OFFERED','CREATE_OFFER',p_context->>'actor',v_app.business_date,v_correlation,v_causation);
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
  VALUES('LoanOfferCreated.v1',v_app.business_date,v_correlation,v_causation,v_key,v_app.country_code,(p_payload->>'financingBankId')::uuid,v_app.currency,'LOAN_APPLICATION',v_app.id,
    jsonb_build_object('applicationId',v_app.id,'offerId',v_offer,'calculationId',p_payload->>'calculationId','approvedAmount',p_payload->>'approvedAmount','expiresAt',p_payload->>'expiresAt'));
  v_response:=jsonb_build_object('applicationId',v_app.id,'offerId',v_offer,'status','OFFERED','correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('CREATE_OFFER',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

CREATE OR REPLACE FUNCTION loan_origination.accept_offer(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_app loan_origination.applications%ROWTYPE; v_offer loan_origination.offers%ROWTYPE;
  v_key varchar:=nullif(trim(p_context->>'idempotencyKey'),''); v_hash char(64):=encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE; v_correlation uuid:=coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid:=nullif(p_context->>'causationId','')::uuid; v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ACCEPT_OFFER:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='ACCEPT_OFFER' AND idempotency_key=v_key;
  IF FOUND THEN IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF; RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN; END IF;
  SELECT * INTO v_app FROM loan_origination.applications WHERE id=(p_payload->>'applicationId')::uuid FOR UPDATE;
  SELECT * INTO v_offer FROM loan_origination.offers WHERE id=(p_payload->>'offerId')::uuid AND application_id=v_app.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Offer was not found'; END IF;
  IF v_app.status<>'OFFERED' OR v_offer.status<>'OFFERED' THEN RAISE EXCEPTION 'Offer is not available for acceptance'; END IF;
  IF v_offer.expires_at<=CURRENT_TIMESTAMP THEN
    UPDATE loan_origination.offers SET status='EXPIRED' WHERE id=v_offer.id;
    UPDATE loan_origination.applications SET status='EXPIRED',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
    INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,reason,business_date,correlation_id,causation_id)
    VALUES(v_app.id,'OFFERED','EXPIRED','EXPIRE_OFFER','SYSTEM','Offer expiry time passed',(p_payload->>'businessDate')::date,v_correlation,v_causation);
    INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
    VALUES('LoanOfferExpired.v1',(p_payload->>'businessDate')::date,v_correlation,v_causation,v_key,v_app.country_code,v_offer.financing_bank_id,v_app.currency,'LOAN_APPLICATION',v_app.id,
      jsonb_build_object('applicationId',v_app.id,'offerId',v_offer.id,'expiredAt',v_offer.expires_at));
    v_response:=jsonb_build_object('applicationId',v_app.id,'offerId',v_offer.id,'status','EXPIRED','correlationId',v_correlation,'duplicate',false);
    INSERT INTO loan_origination.command_receipts VALUES('ACCEPT_OFFER',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
    RETURN QUERY SELECT v_response; RETURN;
  END IF;
  UPDATE loan_origination.offers SET status='ACCEPTED',accepted_at=CURRENT_TIMESTAMP WHERE id=v_offer.id;
  UPDATE loan_origination.applications SET status='ACCOUNT_CREATION_PENDING',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
  INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,business_date,correlation_id,causation_id)
  VALUES(v_app.id,'OFFERED','ACCEPTED','ACCEPT_OFFER',p_context->>'actor',(p_payload->>'businessDate')::date,v_correlation,v_causation),
        (v_app.id,'ACCEPTED','ACCOUNT_CREATION_PENDING','REQUEST_ACCOUNT_CREATION','SYSTEM',(p_payload->>'businessDate')::date,v_correlation,v_causation);
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,financing_bank_id,currency,subject_type,subject_id,data)
  VALUES('LoanOfferAccepted.v1',(p_payload->>'businessDate')::date,v_correlation,v_causation,v_key,v_app.country_code,v_offer.financing_bank_id,v_app.currency,'LOAN_APPLICATION',v_app.id,
    jsonb_build_object('applicationId',v_app.id,'offerId',v_offer.id,'productVersionId',v_offer.product_version_id,'calculationId',v_offer.calculation_id,'approvedAmount',v_offer.approved_amount,'walletRouting',v_offer.wallet_routing,'collateralConditions',v_offer.collateral_conditions));
  v_response:=jsonb_build_object('applicationId',v_app.id,'offerId',v_offer.id,'status','ACCOUNT_CREATION_PENDING','correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('ACCEPT_OFFER',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

CREATE OR REPLACE FUNCTION loan_origination.cancel_application(p_payload jsonb,p_context jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_app loan_origination.applications%ROWTYPE;
  v_key varchar:=nullif(trim(p_context->>'idempotencyKey'),''); v_hash char(64):=encode(digest(p_payload::text,'sha256'),'hex');
  v_receipt loan_origination.command_receipts%ROWTYPE; v_correlation uuid:=coalesce(nullif(p_context->>'correlationId','')::uuid,gen_random_uuid());
  v_causation uuid:=nullif(p_context->>'causationId','')::uuid; v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  IF nullif(trim(p_payload->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'Cancellation reason is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('CANCEL_APPLICATION:'||v_key,0));
  SELECT * INTO v_receipt FROM loan_origination.command_receipts WHERE command_name='CANCEL_APPLICATION' AND idempotency_key=v_key;
  IF FOUND THEN IF v_receipt.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key was already used with different inputs'; END IF; RETURN QUERY SELECT v_receipt.response || '{"duplicate":true}'::jsonb; RETURN; END IF;
  SELECT * INTO v_app FROM loan_origination.applications WHERE id=(p_payload->>'applicationId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application was not found'; END IF;
  IF v_app.status NOT IN ('DRAFT','SUBMITTED','UNDER_REVIEW','MORE_INFORMATION_REQUIRED','APPROVED','OFFERED') THEN RAISE EXCEPTION 'Application may not be cancelled from status %',v_app.status; END IF;
  IF v_app.status='OFFERED' THEN UPDATE loan_origination.offers SET status='CANCELLED' WHERE application_id=v_app.id AND status='OFFERED'; END IF;
  UPDATE loan_origination.applications SET status='CANCELLED',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=v_app.id;
  INSERT INTO loan_origination.application_history(application_id,from_status,to_status,action,actor,reason,business_date,correlation_id,causation_id)
  VALUES(v_app.id,v_app.status,'CANCELLED','CANCEL_APPLICATION',p_context->>'actor',p_payload->>'reason',(p_payload->>'businessDate')::date,v_correlation,v_causation);
  INSERT INTO loan_origination.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,country_code,currency,subject_type,subject_id,data)
  VALUES('LoanApplicationCancelled.v1',(p_payload->>'businessDate')::date,v_correlation,v_causation,v_key,v_app.country_code,v_app.currency,'LOAN_APPLICATION',v_app.id,
    jsonb_build_object('applicationId',v_app.id,'previousStatus',v_app.status,'reason',p_payload->>'reason'));
  v_response:=jsonb_build_object('applicationId',v_app.id,'status','CANCELLED','correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_origination.command_receipts VALUES('CANCEL_APPLICATION',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END; $$;

REVOKE ALL ON SCHEMA loan_origination FROM PUBLIC;
COMMIT;
