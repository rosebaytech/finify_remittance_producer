BEGIN;

ALTER TABLE lending_product.products DROP CONSTRAINT products_family_code_check;
ALTER TABLE lending_product.products ADD CONSTRAINT products_family_code_check CHECK (family_code IN (
  'HPA','CONSUMER_CASH','SCHOOL_FEES','LPG_FINANCE','PURPOSE_FINANCE','SME_TERM',
  'INVOICE_FINANCE','DEALER_FINANCE','STOCK_FINANCE','REVOLVING_CREDIT'
));

INSERT INTO calculation.formula_versions(code,status,description,capabilities)
VALUES('TERM_LOAN_V1','ACTIVE','Generic versioned term-loan calculation formula',
  '{"productFamilies":["CONSUMER_CASH","SCHOOL_FEES","LPG_FINANCE","PURPOSE_FINANCE","SME_TERM","HPA"],"strategies":["REDUCING_BALANCE","SIMPLE_INTEREST","FLAT","ZERO_INTEREST"],"instalmentMethods":["EQUAL_INSTALMENT","EQUAL_PRINCIPAL","INTEREST_ONLY","BULLET"],"dayCountConventions":["FIXED_PERIODIC","ACTUAL_365","ACTUAL_360","ACTUAL_ACTUAL","THIRTY_E_360"],"promotionalPeriods":true,"balloon":true}'::jsonb)
ON CONFLICT(code) DO UPDATE SET capabilities=excluded.capabilities,description=excluded.description;

CREATE OR REPLACE FUNCTION lending_product.assert_version_configuration(p_configuration jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_strategy text:=p_configuration #>> '{calculation,strategy}';
  v_formula text:=p_configuration #>> '{calculation,formulaVersion}';
  v_method text:=p_configuration #>> '{calculation,instalmentMethod}';
  v_day_count text:=p_configuration #>> '{calculation,dayCountConvention}';
  v_term integer;v_free integer;v_rate numeric;v_deposit numeric;v_balloon numeric;
BEGIN
  IF NOT (p_configuration?'calculation' AND p_configuration?'policyVersions' AND p_configuration?'walletRouting' AND p_configuration?'feesAndCharges') THEN
    RAISE EXCEPTION 'Product version requires calculation, policyVersions, walletRouting, and feesAndCharges';
  END IF;
  IF v_strategy NOT IN('REDUCING_BALANCE','SIMPLE_INTEREST','FLAT','ZERO_INTEREST') THEN RAISE EXCEPTION 'Unsupported calculation strategy';END IF;
  IF coalesce(v_formula,'') !~ '^(HPA_TERM|TERM_LOAN)_V[0-9]+$' THEN RAISE EXCEPTION 'An immutable supported formula version is required';END IF;
  IF v_method NOT IN('EQUAL_INSTALMENT','EQUAL_PRINCIPAL','INTEREST_ONLY','BULLET') THEN RAISE EXCEPTION 'Unsupported instalment method';END IF;
  IF p_configuration #>> '{calculation,quotePeriod}' NOT IN('DAILY','WEEKLY','MONTHLY','ANNUAL') THEN RAISE EXCEPTION 'Unsupported quote period';END IF;
  IF p_configuration #>> '{calculation,repaymentFrequency}' NOT IN('DAILY','WEEKLY','FORTNIGHTLY','SEMI_MONTHLY','MONTHLY','QUARTERLY','ANNUAL') THEN RAISE EXCEPTION 'Unsupported repayment frequency';END IF;
  IF v_day_count NOT IN('FIXED_PERIODIC','ACTUAL_365','ACTUAL_360','ACTUAL_ACTUAL','THIRTY_E_360') THEN RAISE EXCEPTION 'Unsupported day-count convention';END IF;
  IF v_formula~'^HPA_TERM_' AND v_day_count<>'FIXED_PERIODIC' THEN RAISE EXCEPTION 'HPA_TERM_V1 supports only FIXED_PERIODIC';END IF;
  v_rate:=(p_configuration #>> '{calculation,quotedRate}')::numeric;v_deposit:=(p_configuration #>> '{calculation,minimumDepositPercentage}')::numeric;v_balloon:=(p_configuration #>> '{calculation,maximumBalloonPercentage}')::numeric;v_term:=(p_configuration #>> '{calculation,termCount}')::integer;v_free:=coalesce((p_configuration #>> '{calculation,interestFreeInstalments}')::integer,0);
  IF v_rate<0 OR v_rate>1000 THEN RAISE EXCEPTION 'Quoted rate is outside the permitted storage range';END IF;
  IF v_strategy='ZERO_INTEREST' AND v_rate<>0 THEN RAISE EXCEPTION 'Zero-interest products must have a zero quoted rate';END IF;
  IF v_deposit<0 OR v_deposit>100 THEN RAISE EXCEPTION 'Minimum deposit percentage must be between 0 and 100';END IF;
  IF v_balloon<0 OR v_balloon>100 THEN RAISE EXCEPTION 'Maximum balloon percentage must be between 0 and 100';END IF;
  IF (p_configuration #>> '{calculation,balloonAllowed}')::boolean=false AND v_balloon<>0 THEN RAISE EXCEPTION 'Maximum balloon percentage must be zero when balloon is disabled';END IF;
  IF v_term<=0 THEN RAISE EXCEPTION 'Term count must be positive';END IF;
  IF v_free<0 OR v_free>v_term THEN RAISE EXCEPTION 'Interest-free instalments must be between zero and the term count';END IF;
END $$;

CREATE OR REPLACE FUNCTION lending_product.assert_product_family_configuration(p_family varchar,p_configuration jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_formula text:=p_configuration #>> '{calculation,formulaVersion}';
BEGIN
  PERFORM lending_product.assert_version_configuration(p_configuration);
  IF p_family IN('INVOICE_FINANCE','DEALER_FINANCE','STOCK_FINANCE','REVOLVING_CREDIT') THEN
    RAISE EXCEPTION '% requires a facility/drawdown calculation engine and cannot use a term-loan formula',p_family;
  END IF;
  IF p_family<>'HPA' AND v_formula !~ '^TERM_LOAN_V[0-9]+$' THEN
    RAISE EXCEPTION '% requires a TERM_LOAN formula version',p_family;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION lending_product.create_product_version(p_product_id uuid,p_configuration jsonb,p_effective_from date,p_effective_to date,p_actor varchar)
RETURNS TABLE(id uuid,version integer,status varchar) LANGUAGE plpgsql AS $$
DECLARE v_version integer;v_id uuid;v_family varchar;
BEGIN
  IF nullif(trim(p_actor),'') IS NULL THEN RAISE EXCEPTION 'Actor is required';END IF;
  SELECT p.family_code INTO v_family FROM lending_product.products p JOIN lending_product.financing_banks b ON b.id=p.financing_bank_id
    WHERE p.id=p_product_id AND p.status='ACTIVE' AND b.status='ACTIVE' FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'An active product and financing bank are required';END IF;
  PERFORM lending_product.assert_product_family_configuration(v_family,p_configuration);
  SELECT coalesce(max(v.version),0)+1 INTO v_version FROM lending_product.product_versions v WHERE v.product_id=p_product_id;
  INSERT INTO lending_product.product_versions(product_id,version,effective_from,effective_to,configuration,created_by)
    VALUES(p_product_id,v_version,p_effective_from,p_effective_to,p_configuration,trim(p_actor)) RETURNING product_versions.id INTO v_id;
  INSERT INTO lending_product.product_version_history(product_version_id,from_status,to_status,action,actor)VALUES(v_id,NULL,'DRAFT','CREATE',trim(p_actor));
  RETURN QUERY SELECT v_id,v_version,'DRAFT'::varchar;
END $$;

COMMIT;
