BEGIN;
DO $$
BEGIN
  IF to_regclass('calculation.formula_versions') IS NULL THEN RAISE EXCEPTION 'formula_versions missing'; END IF;
  IF to_regclass('calculation.schedule_calculations') IS NULL THEN RAISE EXCEPTION 'schedule_calculations missing'; END IF;
  IF to_regclass('calculation.trace_links') IS NULL THEN RAISE EXCEPTION 'trace_links missing'; END IF;
  IF to_regclass('calculation.outbox_events') IS NULL THEN RAISE EXCEPTION 'outbox_events missing'; END IF;
  IF to_regprocedure('calculation.record_schedule_calculation(jsonb,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'record_schedule_calculation missing';
  END IF;
END;
$$;
ROLLBACK;
