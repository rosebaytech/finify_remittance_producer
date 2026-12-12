\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE v_bank uuid:=gen_random_uuid();v_product uuid:=gen_random_uuid();v_facility uuid:=gen_random_uuid();v_config jsonb;v_version uuid;
BEGIN
 INSERT INTO lending_product.financing_banks(id,code,name,country_code,legal_entity_ref,created_by)VALUES(v_bank,'SMOKE_TERM_BANK','Smoke Bank','KE','SMOKE-LEGAL','smoke');
 INSERT INTO lending_product.products(id,financing_bank_id,family_code,code,name,currency,created_by)VALUES(v_product,v_bank,'SCHOOL_FEES','SCHOOL_TERM_SMOKE','School Fees','KES','smoke');
 v_config:=jsonb_build_object('calculation',jsonb_build_object('formulaVersion','TERM_LOAN_V1','strategy','SIMPLE_INTEREST','instalmentMethod','INTEREST_ONLY','quotePeriod','ANNUAL','quotedRate','18','termCount',3,'repaymentFrequency','QUARTERLY','minimumDepositPercentage','0','balloonAllowed',false,'maximumBalloonPercentage','0','dayCountConvention','ACTUAL_365','roundingMode','HALF_UP','interestFreeInstalments',1),'policyVersions',jsonb_build_object(),'walletRouting',jsonb_build_object(),'feesAndCharges',jsonb_build_object());
 SELECT id INTO v_version FROM lending_product.create_product_version(v_product,v_config,CURRENT_DATE,NULL,'smoke-maker');
 IF v_version IS NULL THEN RAISE EXCEPTION 'School-fee term product version was not created';END IF;
 INSERT INTO lending_product.products(id,financing_bank_id,family_code,code,name,currency,created_by)VALUES(v_facility,v_bank,'INVOICE_FINANCE','INVOICE_SMOKE','Invoice Facility','KES','smoke');
 BEGIN
  PERFORM lending_product.create_product_version(v_facility,v_config,CURRENT_DATE,NULL,'smoke-maker');
  RAISE EXCEPTION 'Facility product incorrectly accepted a term-loan formula';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE '%requires a facility/drawdown calculation engine%' THEN RAISE;END IF;
 END;
END $$;
ROLLBACK;
