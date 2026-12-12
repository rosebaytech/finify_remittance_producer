DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM calculation.formula_versions WHERE code='TERM_LOAN_V1' AND status='ACTIVE')THEN RAISE EXCEPTION 'TERM_LOAN_V1 is not active';END IF;
 IF to_regprocedure('lending_product.assert_product_family_configuration(character varying,jsonb)')IS NULL THEN RAISE EXCEPTION 'Product-family validator is missing';END IF;
END $$;
SELECT family_code FROM lending_product.products WHERE family_code IN('SCHOOL_FEES','LPG_FINANCE') GROUP BY family_code ORDER BY family_code;
