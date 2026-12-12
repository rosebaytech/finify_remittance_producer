BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM lending_product.products WHERE family_code IN('SCHOOL_FEES','LPG_FINANCE'))THEN RAISE EXCEPTION 'Cannot roll back while new product-family records exist';END IF;
 IF EXISTS(SELECT 1 FROM calculation.schedule_calculations WHERE formula_version='TERM_LOAN_V1')THEN RAISE EXCEPTION 'Cannot roll back while TERM_LOAN_V1 calculations exist';END IF;
END $$;
DELETE FROM calculation.formula_versions WHERE code='TERM_LOAN_V1';
ALTER TABLE lending_product.products DROP CONSTRAINT products_family_code_check;
ALTER TABLE lending_product.products ADD CONSTRAINT products_family_code_check CHECK(family_code IN('HPA','CONSUMER_CASH','PURPOSE_FINANCE','SME_TERM','INVOICE_FINANCE','DEALER_FINANCE','STOCK_FINANCE','REVOLVING_CREDIT'));
CREATE OR REPLACE FUNCTION lending_product.assert_version_configuration(p_configuration jsonb)RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_strategy text:=p_configuration #>> '{calculation,strategy}';v_rate numeric;v_deposit numeric;v_balloon numeric;
BEGIN
 IF NOT(p_configuration?'calculation'AND p_configuration?'policyVersions'AND p_configuration?'walletRouting'AND p_configuration?'feesAndCharges')THEN RAISE EXCEPTION 'Product version requires calculation, policyVersions, walletRouting, and feesAndCharges';END IF;
 IF v_strategy NOT IN('REDUCING_BALANCE','FLAT','ZERO_INTEREST')THEN RAISE EXCEPTION 'Unsupported calculation strategy';END IF;
 IF coalesce(p_configuration #>> '{calculation,formulaVersion}','')!~'^HPA_TERM_V[0-9]+$'THEN RAISE EXCEPTION 'An immutable HPA formula version is required';END IF;
 IF p_configuration #>> '{calculation,instalmentMethod}'NOT IN('EQUAL_INSTALMENT','EQUAL_PRINCIPAL')THEN RAISE EXCEPTION 'Unsupported instalment method';END IF;
 IF p_configuration #>> '{calculation,quotePeriod}'NOT IN('DAILY','MONTHLY','ANNUAL')THEN RAISE EXCEPTION 'Unsupported quote period';END IF;
 v_rate:=(p_configuration #>> '{calculation,quotedRate}')::numeric;v_deposit:=(p_configuration #>> '{calculation,minimumDepositPercentage}')::numeric;v_balloon:=(p_configuration #>> '{calculation,maximumBalloonPercentage}')::numeric;
 IF v_rate<0 OR v_rate>1000 THEN RAISE EXCEPTION 'Quoted rate is outside the permitted storage range';END IF;IF v_strategy='ZERO_INTEREST'AND v_rate<>0 THEN RAISE EXCEPTION 'Zero-interest products must have a zero quoted rate';END IF;
 IF v_deposit<0 OR v_deposit>100 THEN RAISE EXCEPTION 'Minimum deposit percentage must be between 0 and 100';END IF;IF v_balloon<0 OR v_balloon>100 THEN RAISE EXCEPTION 'Maximum balloon percentage must be between 0 and 100';END IF;
 IF(p_configuration #>> '{calculation,balloonAllowed}')::boolean=false AND v_balloon<>0 THEN RAISE EXCEPTION 'Maximum balloon percentage must be zero when balloon is disabled';END IF;IF(p_configuration #>> '{calculation,termCount}')::integer<=0 THEN RAISE EXCEPTION 'Term count must be positive';END IF;
END $$;
CREATE OR REPLACE FUNCTION lending_product.assert_product_family_configuration(p_family varchar,p_configuration jsonb)RETURNS void LANGUAGE plpgsql AS $$ BEGIN PERFORM lending_product.assert_version_configuration(p_configuration);END $$;
COMMIT;
