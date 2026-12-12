BEGIN;

CREATE TABLE loan_account.accounting_instructions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES loan_account.accounts(id),
  instruction_type varchar(100) NOT NULL,
  status varchar(30) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','POSTED','FAILED','RETRY_SCHEDULED','REVERSED')),
  business_date date NOT NULL,
  correlation_id uuid NOT NULL,
  idempotency_key varchar(240) NOT NULL,
  components jsonb NOT NULL,
  external_journal_id varchar(200),
  failure_reason varchar(500),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  posted_at timestamptz,
  UNIQUE (instruction_type, idempotency_key)
);

CREATE INDEX loan_accounting_instruction_queue
  ON loan_account.accounting_instructions(status, next_retry_at, created_at)
  WHERE status IN ('PENDING','FAILED','RETRY_SCHEDULED');
CREATE INDEX loan_accounting_instruction_account
  ON loan_account.accounting_instructions(account_id, created_at);

CREATE OR REPLACE FUNCTION loan_account.emit_accounting_instruction(
  p_account uuid,
  p_instruction varchar,
  p_date date,
  p_correlation uuid,
  p_key varchar,
  p_data jsonb
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_instruction_id uuid;
  v_instruction_key varchar := p_key || ':accounting:' || p_instruction;
BEGIN
  INSERT INTO loan_account.accounting_instructions(
    account_id,instruction_type,business_date,correlation_id,idempotency_key,components
  ) VALUES (
    p_account,p_instruction,p_date,p_correlation,v_instruction_key,p_data
  )
  ON CONFLICT (instruction_type,idempotency_key) DO UPDATE
    SET updated_at = loan_account.accounting_instructions.updated_at
  RETURNING id INTO v_instruction_id;

  INSERT INTO loan_account.outbox_events(
    event_type,business_date,correlation_id,idempotency_key,country_code,
    financing_bank_id,currency,subject_type,subject_id,data
  )
  SELECT
    'AccountingInstructionCreated.v1',p_date,p_correlation,v_instruction_key,
    country_code,financing_bank_id,currency,'LOAN_ACCOUNT',id,
    jsonb_build_object(
      'instructionId',v_instruction_id,
      'instructionType',p_instruction,
      'loanAccountId',id,
      'productVersionId',product_version_id,
      'applicationId',application_id,
      'components',p_data
    )
  FROM loan_account.accounts
  WHERE id=p_account
    AND NOT EXISTS (
      SELECT 1 FROM loan_account.outbox_events e
      WHERE e.event_type='AccountingInstructionCreated.v1'
        AND e.idempotency_key=v_instruction_key
    );
END $$;

CREATE OR REPLACE FUNCTION loan_account.record_accounting_instruction_result(
  p jsonb,
  c jsonb
) RETURNS TABLE(result jsonb) LANGUAGE plpgsql AS $$
DECLARE
  v_key varchar := nullif(trim(c->>'idempotencyKey'),'');
  v_hash char(64) := encode(digest(p::text,'sha256'),'hex');
  v_receipt loan_account.command_receipts%ROWTYPE;
  v_instruction loan_account.accounting_instructions%ROWTYPE;
  v_status varchar := p->>'status';
  v_correlation uuid := coalesce(nullif(c->>'correlationId','')::uuid,gen_random_uuid());
  v_response jsonb;
BEGIN
  IF v_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required'; END IF;
  IF v_status NOT IN ('POSTED','FAILED','RETRY_SCHEDULED') THEN
    RAISE EXCEPTION 'Accounting result status is invalid';
  END IF;
  IF v_status='POSTED' AND nullif(trim(p->>'externalJournalId'),'') IS NULL THEN
    RAISE EXCEPTION 'externalJournalId is required when accounting is posted';
  END IF;
  IF v_status IN ('FAILED','RETRY_SCHEDULED') AND nullif(trim(p->>'failureReason'),'') IS NULL THEN
    RAISE EXCEPTION 'failureReason is required when accounting is not posted';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('ACCOUNTING_RESULT:'||v_key,0));
  SELECT * INTO v_receipt
  FROM loan_account.command_receipts
  WHERE command_name='ACCOUNTING_RESULT' AND idempotency_key=v_key;
  IF FOUND THEN
    IF v_receipt.request_hash<>v_hash THEN
      RAISE EXCEPTION 'Idempotency key reused with different inputs';
    END IF;
    RETURN QUERY SELECT v_receipt.response||'{"duplicate":true}'::jsonb;
    RETURN;
  END IF;

  SELECT * INTO v_instruction
  FROM loan_account.accounting_instructions
  WHERE id=(p->>'instructionId')::uuid
    AND account_id=(p->>'accountId')::uuid
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Accounting instruction was not found'; END IF;
  IF v_instruction.status IN ('POSTED','REVERSED') THEN
    RAISE EXCEPTION 'Accounting instruction is already final';
  END IF;

  UPDATE loan_account.accounting_instructions
  SET status=v_status,
      external_journal_id=CASE WHEN v_status='POSTED' THEN p->>'externalJournalId' ELSE external_journal_id END,
      failure_reason=CASE WHEN v_status='POSTED' THEN NULL ELSE p->>'failureReason' END,
      attempt_count=attempt_count+1,
      next_retry_at=CASE WHEN v_status='RETRY_SCHEDULED' THEN nullif(p->>'nextRetryAt','')::timestamptz ELSE NULL END,
      posted_at=CASE WHEN v_status='POSTED' THEN CURRENT_TIMESTAMP ELSE posted_at END,
      updated_at=CURRENT_TIMESTAMP
  WHERE id=v_instruction.id;

  INSERT INTO loan_account.outbox_events(
    event_type,business_date,correlation_id,causation_id,idempotency_key,
    country_code,financing_bank_id,currency,subject_type,subject_id,data
  )
  SELECT
    CASE WHEN v_status='POSTED' THEN 'AccountingInstructionPosted.v1'
         ELSE 'AccountingInstructionPostingFailed.v1' END,
    (p->>'businessDate')::date,v_correlation,nullif(c->>'causationId','')::uuid,v_key,
    country_code,financing_bank_id,currency,'LOAN_ACCOUNT',id,
    jsonb_build_object(
      'instructionId',v_instruction.id,
      'instructionType',v_instruction.instruction_type,
      'status',v_status,
      'externalJournalId',p->>'externalJournalId',
      'failureReason',p->>'failureReason',
      'nextRetryAt',p->>'nextRetryAt'
    )
  FROM loan_account.accounts WHERE id=v_instruction.account_id;

  v_response:=jsonb_build_object(
    'loanAccountId',v_instruction.account_id,
    'instructionId',v_instruction.id,
    'status',v_status,
    'correlationId',v_correlation,
    'duplicate',false
  );
  INSERT INTO loan_account.command_receipts
  VALUES('ACCOUNTING_RESULT',v_key,v_hash,v_response,CURRENT_TIMESTAMP);
  RETURN QUERY SELECT v_response;
END $$;

COMMIT;
