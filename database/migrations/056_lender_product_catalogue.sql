BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS lending_product;

CREATE TABLE lending_product.financing_banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(40) NOT NULL,
  name varchar(160) NOT NULL,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  legal_entity_ref varchar(120) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','RETIRED')),
  created_by varchar(160) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(country_code,code)
);

CREATE TABLE lending_product.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  financing_bank_id uuid NOT NULL REFERENCES lending_product.financing_banks(id),
  family_code varchar(40) NOT NULL CHECK (family_code IN (
    'HPA','CONSUMER_CASH','PURPOSE_FINANCE','SME_TERM','INVOICE_FINANCE',
    'DEALER_FINANCE','STOCK_FINANCE','REVOLVING_CREDIT'
  )),
  code varchar(50) NOT NULL,
  name varchar(160) NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','RETIRED')),
  created_by varchar(160) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(financing_bank_id,code)
);

CREATE TABLE lending_product.product_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES lending_product.products(id),
  version integer NOT NULL CHECK (version > 0),
  status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','ACTIVE','RETIRED')),
  effective_from date NOT NULL,
  effective_to date NULL,
  configuration jsonb NOT NULL,
  created_by varchar(160) NOT NULL,
  submitted_by varchar(160) NULL,
  approved_by varchar(160) NULL,
  activated_by varchar(160) NULL,
  retired_by varchar(160) NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at timestamptz NULL,
  approved_at timestamptz NULL,
  activated_at timestamptz NULL,
  retired_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK (jsonb_typeof(configuration)='object'),
  UNIQUE(product_id,version)
);

CREATE UNIQUE INDEX product_versions_one_active
  ON lending_product.product_versions(product_id) WHERE status='ACTIVE';

CREATE TABLE lending_product.product_version_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_version_id uuid NOT NULL REFERENCES lending_product.product_versions(id),
  from_status varchar(20) NULL,
  to_status varchar(20) NOT NULL,
  action varchar(30) NOT NULL,
  actor varchar(160) NOT NULL,
  reason varchar(500) NULL,
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX product_version_history_timeline
  ON lending_product.product_version_history(product_version_id,occurred_at,id);

CREATE TABLE lending_product.outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type varchar(80) NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type varchar(120) NOT NULL,
  event_version integer NOT NULL DEFAULT 1,
  payload jsonb NOT NULL,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at timestamptz NULL,
  publish_attempts integer NOT NULL DEFAULT 0
);

CREATE INDEX product_outbox_unpublished
  ON lending_product.outbox_events(occurred_at) WHERE published_at IS NULL;

CREATE OR REPLACE FUNCTION lending_product.assert_version_configuration(p_configuration jsonb)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_strategy text := p_configuration #>> '{calculation,strategy}';
  v_rate numeric;
  v_deposit numeric;
  v_balloon numeric;
BEGIN
  IF NOT (p_configuration ? 'calculation' AND p_configuration ? 'policyVersions'
      AND p_configuration ? 'walletRouting' AND p_configuration ? 'feesAndCharges') THEN
    RAISE EXCEPTION 'Product version requires calculation, policyVersions, walletRouting, and feesAndCharges';
  END IF;
  IF v_strategy NOT IN ('REDUCING_BALANCE','FLAT','ZERO_INTEREST') THEN
    RAISE EXCEPTION 'Unsupported calculation strategy';
  END IF;
  IF coalesce(p_configuration #>> '{calculation,formulaVersion}','') !~ '^HPA_TERM_V[0-9]+$' THEN
    RAISE EXCEPTION 'An immutable HPA formula version is required';
  END IF;
  IF p_configuration #>> '{calculation,instalmentMethod}' NOT IN ('EQUAL_INSTALMENT','EQUAL_PRINCIPAL') THEN
    RAISE EXCEPTION 'Unsupported instalment method';
  END IF;
  IF p_configuration #>> '{calculation,quotePeriod}' NOT IN ('DAILY','MONTHLY','ANNUAL') THEN
    RAISE EXCEPTION 'Unsupported quote period';
  END IF;
  v_rate := (p_configuration #>> '{calculation,quotedRate}')::numeric;
  v_deposit := (p_configuration #>> '{calculation,minimumDepositPercentage}')::numeric;
  v_balloon := (p_configuration #>> '{calculation,maximumBalloonPercentage}')::numeric;
  IF v_rate < 0 OR v_rate > 1000 THEN RAISE EXCEPTION 'Quoted rate is outside the permitted storage range'; END IF;
  IF v_strategy='ZERO_INTEREST' AND v_rate<>0 THEN RAISE EXCEPTION 'Zero-interest products must have a zero quoted rate'; END IF;
  IF v_deposit < 0 OR v_deposit > 100 THEN RAISE EXCEPTION 'Minimum deposit percentage must be between 0 and 100'; END IF;
  IF v_balloon < 0 OR v_balloon > 100 THEN RAISE EXCEPTION 'Maximum balloon percentage must be between 0 and 100'; END IF;
  IF (p_configuration #>> '{calculation,balloonAllowed}')::boolean=false AND v_balloon<>0 THEN
    RAISE EXCEPTION 'Maximum balloon percentage must be zero when balloon is disabled';
  END IF;
  IF (p_configuration #>> '{calculation,termCount}')::integer <= 0 THEN RAISE EXCEPTION 'Term count must be positive'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION lending_product.create_product_version(
  p_product_id uuid,
  p_configuration jsonb,
  p_effective_from date,
  p_effective_to date,
  p_actor varchar
)
RETURNS TABLE(id uuid, version integer, status varchar)
LANGUAGE plpgsql
AS $$
DECLARE
  v_version integer;
  v_id uuid;
BEGIN
  IF nullif(trim(p_actor),'') IS NULL THEN RAISE EXCEPTION 'Actor is required'; END IF;
  PERFORM 1 FROM lending_product.products p
   JOIN lending_product.financing_banks b ON b.id=p.financing_bank_id
   WHERE p.id=p_product_id AND p.status='ACTIVE' AND b.status='ACTIVE' FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'An active product and financing bank are required'; END IF;
  PERFORM lending_product.assert_version_configuration(p_configuration);
  SELECT coalesce(max(v.version),0)+1 INTO v_version
    FROM lending_product.product_versions v WHERE v.product_id=p_product_id;
  INSERT INTO lending_product.product_versions(
    product_id,version,effective_from,effective_to,configuration,created_by
  ) VALUES(p_product_id,v_version,p_effective_from,p_effective_to,p_configuration,trim(p_actor))
  RETURNING product_versions.id INTO v_id;
  INSERT INTO lending_product.product_version_history(
    product_version_id,from_status,to_status,action,actor
  ) VALUES(v_id,NULL,'DRAFT','CREATE',trim(p_actor));
  RETURN QUERY SELECT v_id,v_version,'DRAFT'::varchar;
END;
$$;

CREATE OR REPLACE FUNCTION lending_product.transition_product_version(
  p_version_id uuid,
  p_action varchar,
  p_actor varchar,
  p_reason varchar DEFAULT NULL
)
RETURNS TABLE(id uuid, version integer, status varchar)
LANGUAGE plpgsql
AS $$
DECLARE
  v_record lending_product.product_versions%ROWTYPE;
  v_previous_active lending_product.product_versions%ROWTYPE;
  v_new_status varchar(20);
BEGIN
  IF nullif(trim(p_actor),'') IS NULL THEN RAISE EXCEPTION 'Actor is required'; END IF;
  SELECT * INTO v_record FROM lending_product.product_versions WHERE product_versions.id=p_version_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product version was not found'; END IF;
  v_new_status := CASE upper(p_action)
    WHEN 'SUBMIT' THEN 'SUBMITTED'
    WHEN 'APPROVE' THEN 'APPROVED'
    WHEN 'ACTIVATE' THEN 'ACTIVE'
    WHEN 'RETIRE' THEN 'RETIRED'
    ELSE NULL
  END;
  IF v_new_status IS NULL THEN RAISE EXCEPTION 'Unsupported product-version action'; END IF;
  IF (upper(p_action)='SUBMIT' AND v_record.status<>'DRAFT')
    OR (upper(p_action)='APPROVE' AND v_record.status<>'SUBMITTED')
    OR (upper(p_action)='ACTIVATE' AND v_record.status<>'APPROVED')
    OR (upper(p_action)='RETIRE' AND v_record.status<>'ACTIVE') THEN
    RAISE EXCEPTION 'Invalid transition from % using %',v_record.status,upper(p_action);
  END IF;
  IF upper(p_action)='APPROVE' AND trim(p_actor) IN (v_record.created_by,v_record.submitted_by) THEN
    RAISE EXCEPTION 'Maker and checker must be different actors';
  END IF;
  IF upper(p_action)='ACTIVATE' AND trim(p_actor)=v_record.approved_by THEN
    RAISE EXCEPTION 'Approver and activator must be different actors';
  END IF;
  IF upper(p_action) IN ('APPROVE','ACTIVATE') THEN
    PERFORM lending_product.assert_version_configuration(v_record.configuration);
  END IF;
  IF upper(p_action)='ACTIVATE' THEN
    SELECT * INTO v_previous_active
      FROM lending_product.product_versions
     WHERE product_id=v_record.product_id AND status='ACTIVE' AND id<>p_version_id
     FOR UPDATE;
    UPDATE lending_product.product_versions
       SET status='RETIRED',retired_by=trim(p_actor),retired_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
     WHERE product_id=v_record.product_id AND status='ACTIVE' AND id<>p_version_id;
    IF FOUND THEN
      INSERT INTO lending_product.product_version_history(
        product_version_id,from_status,to_status,action,actor,reason
      ) VALUES(v_previous_active.id,'ACTIVE','RETIRED','SUPERSEDE',trim(p_actor),
               'Superseded by product version ' || v_record.version);
      INSERT INTO lending_product.outbox_events(aggregate_type,aggregate_id,event_type,payload)
      VALUES('PRODUCT_VERSION',v_previous_active.id,'ProductVersionRetired.v1',
        jsonb_build_object('productVersionId',v_previous_active.id,'productId',v_previous_active.product_id,
                           'version',v_previous_active.version,'status','RETIRED','actor',trim(p_actor),
                           'supersededByProductVersionId',p_version_id));
    END IF;
  END IF;
  UPDATE lending_product.product_versions SET
    status=v_new_status,
    submitted_by=CASE WHEN upper(p_action)='SUBMIT' THEN trim(p_actor) ELSE submitted_by END,
    submitted_at=CASE WHEN upper(p_action)='SUBMIT' THEN CURRENT_TIMESTAMP ELSE submitted_at END,
    approved_by=CASE WHEN upper(p_action)='APPROVE' THEN trim(p_actor) ELSE approved_by END,
    approved_at=CASE WHEN upper(p_action)='APPROVE' THEN CURRENT_TIMESTAMP ELSE approved_at END,
    activated_by=CASE WHEN upper(p_action)='ACTIVATE' THEN trim(p_actor) ELSE activated_by END,
    activated_at=CASE WHEN upper(p_action)='ACTIVATE' THEN CURRENT_TIMESTAMP ELSE activated_at END,
    retired_by=CASE WHEN upper(p_action)='RETIRE' THEN trim(p_actor) ELSE retired_by END,
    retired_at=CASE WHEN upper(p_action)='RETIRE' THEN CURRENT_TIMESTAMP ELSE retired_at END,
    updated_at=CURRENT_TIMESTAMP
  WHERE product_versions.id=p_version_id;
  INSERT INTO lending_product.product_version_history(
    product_version_id,from_status,to_status,action,actor,reason
  ) VALUES(p_version_id,v_record.status,v_new_status,upper(p_action),trim(p_actor),p_reason);
  IF upper(p_action) IN ('ACTIVATE','RETIRE') THEN
    INSERT INTO lending_product.outbox_events(aggregate_type,aggregate_id,event_type,payload)
    VALUES('PRODUCT_VERSION',p_version_id,
      CASE WHEN upper(p_action)='ACTIVATE' THEN 'ProductVersionActivated.v1' ELSE 'ProductVersionRetired.v1' END,
      jsonb_build_object('productVersionId',p_version_id,'productId',v_record.product_id,'version',v_record.version,
                         'status',v_new_status,'effectiveFrom',v_record.effective_from,'actor',trim(p_actor)));
  END IF;
  RETURN QUERY SELECT p_version_id,v_record.version,v_new_status;
END;
$$;

REVOKE ALL ON SCHEMA lending_product FROM PUBLIC;

COMMIT;
