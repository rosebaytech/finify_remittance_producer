BEGIN;

CREATE OR REPLACE FUNCTION loan_collection.revoke_mandate(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_key varchar:=nullif(trim(c->>'idempotencyKey'),'');
  v_hash char(64):=encode(digest(p::text,'sha256'),'hex');
  v_old loan_collection.command_receipts%ROWTYPE;
  v_mandate loan_collection.mandates%ROWTYPE;
  v_correlation uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());
  v_response jsonb;
BEGIN
  IF v_key IS NULL OR nullif(trim(c->>'actor'),'') IS NULL THEN RAISE EXCEPTION 'Idempotency key and actor are required'; END IF;
  IF nullif(trim(p->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'Mandate revocation reason is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('REVOKE_MANDATE:'||v_key,0));
  SELECT * INTO v_old FROM loan_collection.command_receipts WHERE command_name='REVOKE_MANDATE' AND idempotency_key=v_key;
  IF FOUND THEN
    IF v_old.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key reused with different inputs'; END IF;
    RETURN QUERY SELECT v_old.response||'{"duplicate":true}'::jsonb; RETURN;
  END IF;
  SELECT * INTO v_mandate FROM loan_collection.mandates WHERE id=(p->>'mandateId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Collection mandate was not found'; END IF;
  IF v_mandate.status<>'ACTIVE' THEN RAISE EXCEPTION 'Only an active collection mandate can be revoked'; END IF;
  UPDATE loan_collection.mandates SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP,revoked_by=c->>'actor',revocation_reason=p->>'reason',updated_at=CURRENT_TIMESTAMP WHERE id=v_mandate.id;
  UPDATE loan_collection.attempts SET status='CANCELLED',failure_reason='Mandate revoked before submission',completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
    WHERE mandate_id=v_mandate.id AND status='SCHEDULED';
  INSERT INTO loan_collection.attempt_history(attempt_id,from_status,to_status,action,actor,detail,correlation_id)
    SELECT id,'SCHEDULED','CANCELLED','MANDATE_REVOKED',c->>'actor',jsonb_build_object('reason',p->>'reason'),correlation_id
    FROM loan_collection.attempts WHERE mandate_id=v_mandate.id AND status='CANCELLED' AND failure_reason='Mandate revoked before submission';
  v_response:=jsonb_build_object('mandateId',v_mandate.id,'accountId',v_mandate.account_id,'status','REVOKED','correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_collection.command_receipts VALUES('REVOKE_MANDATE',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  INSERT INTO loan_collection.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,subject_type,subject_id,data)
    VALUES('CollectionMandateRevoked.v1',(p->>'businessDate')::date,v_correlation,nullif(c->>'causationId','')::uuid,v_key,'COLLECTION_MANDATE',v_mandate.id,v_response||jsonb_build_object('reason',p->>'reason'));
  RETURN QUERY SELECT v_response;
END $$;

CREATE OR REPLACE FUNCTION loan_collection.resolve_reconciliation(p jsonb,c jsonb)
RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_key varchar:=nullif(trim(c->>'idempotencyKey'),'');
  v_hash char(64):=encode(digest(p::text,'sha256'),'hex');
  v_old loan_collection.command_receipts%ROWTYPE;
  v_case loan_collection.reconciliation_cases%ROWTYPE;
  v_action varchar:=upper(p->>'action');
  v_status varchar;
  v_correlation uuid:=coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());
  v_response jsonb;
BEGIN
  IF v_key IS NULL OR nullif(trim(c->>'actor'),'') IS NULL THEN RAISE EXCEPTION 'Idempotency key and actor are required'; END IF;
  IF nullif(trim(p->>'resolution'),'') IS NULL THEN RAISE EXCEPTION 'A reconciliation resolution is required'; END IF;
  v_status:=CASE v_action WHEN 'RESOLVE' THEN 'RESOLVED' WHEN 'REQUIRE_MANUAL_ACTION' THEN 'MANUAL_ACTION_REQUIRED' WHEN 'CANCEL' THEN 'CANCELLED' END;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Unsupported reconciliation action'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('RESOLVE_RECONCILIATION:'||v_key,0));
  SELECT * INTO v_old FROM loan_collection.command_receipts WHERE command_name='RESOLVE_RECONCILIATION' AND idempotency_key=v_key;
  IF FOUND THEN
    IF v_old.request_hash<>v_hash THEN RAISE EXCEPTION 'Idempotency key reused with different inputs'; END IF;
    RETURN QUERY SELECT v_old.response||'{"duplicate":true}'::jsonb; RETURN;
  END IF;
  SELECT * INTO v_case FROM loan_collection.reconciliation_cases WHERE id=(p->>'caseId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation case was not found'; END IF;
  IF v_case.status IN ('RESOLVED','CANCELLED') THEN RAISE EXCEPTION 'Reconciliation case is already final'; END IF;
  IF v_status='RESOLVED' AND EXISTS(SELECT 1 FROM loan_collection.attempts WHERE id=v_case.attempt_id AND status='RECONCILIATION_REQUIRED') THEN
    RAISE EXCEPTION 'Collection must be posted to servicing before the case can be resolved';
  END IF;
  UPDATE loan_collection.reconciliation_cases SET status=v_status,resolution=p->>'resolution',observed_amount=coalesce(nullif(p->>'observedAmount','')::numeric,observed_amount),
    assigned_to=coalesce(nullif(p->>'assignedTo',''),assigned_to),resolved_by=CASE WHEN v_status IN ('RESOLVED','CANCELLED') THEN c->>'actor' ELSE resolved_by END,
    resolved_at=CASE WHEN v_status IN ('RESOLVED','CANCELLED') THEN CURRENT_TIMESTAMP ELSE resolved_at END WHERE id=v_case.id;
  v_response:=jsonb_build_object('caseId',v_case.id,'attemptId',v_case.attempt_id,'accountId',v_case.account_id,'status',v_status,'correlationId',v_correlation,'duplicate',false);
  INSERT INTO loan_collection.command_receipts VALUES('RESOLVE_RECONCILIATION',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  INSERT INTO loan_collection.outbox_events(event_type,business_date,correlation_id,causation_id,idempotency_key,subject_type,subject_id,data)
    VALUES(CASE v_status WHEN 'RESOLVED' THEN 'CollectionReconciliationResolved.v1' WHEN 'MANUAL_ACTION_REQUIRED' THEN 'CollectionReconciliationManualActionRequired.v1' ELSE 'CollectionReconciliationCancelled.v1' END,
      (p->>'businessDate')::date,v_correlation,nullif(c->>'causationId','')::uuid,v_key,'COLLECTION_RECONCILIATION',v_case.id,v_response||jsonb_build_object('resolution',p->>'resolution'));
  RETURN QUERY SELECT v_response;
END $$;

COMMIT;
