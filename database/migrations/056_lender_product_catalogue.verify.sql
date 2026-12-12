BEGIN;
DO $$
BEGIN
  IF to_regclass('lending_product.financing_banks') IS NULL THEN RAISE EXCEPTION 'financing_banks missing'; END IF;
  IF to_regclass('lending_product.products') IS NULL THEN RAISE EXCEPTION 'products missing'; END IF;
  IF to_regclass('lending_product.product_versions') IS NULL THEN RAISE EXCEPTION 'product_versions missing'; END IF;
  IF to_regclass('lending_product.product_version_history') IS NULL THEN RAISE EXCEPTION 'product_version_history missing'; END IF;
  IF to_regclass('lending_product.outbox_events') IS NULL THEN RAISE EXCEPTION 'outbox_events missing'; END IF;
  IF to_regprocedure('lending_product.create_product_version(uuid,jsonb,date,date,character varying)') IS NULL THEN
    RAISE EXCEPTION 'create_product_version missing';
  END IF;
  IF to_regprocedure('lending_product.transition_product_version(uuid,character varying,character varying,character varying)') IS NULL THEN
    RAISE EXCEPTION 'transition_product_version missing';
  END IF;
END;
$$;
ROLLBACK;
