import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AttemptResultDto, CreateAttemptDto, CreateMandateDto, CreatePolicyDto, PolicyTransitionDto, ReconciliationDecisionDto, ReconciliationRetryDto, RevokeMandateDto } from './collection.dto';
import { validateCollectionPolicy } from './policy-validator';
import { ServicingClient } from './servicing.client';

export type CommandContext = { idempotencyKey: string; actor: string; correlationId?: string; causationId?: string };
type DbError = Error & { code?: string };
@Injectable()
export class CollectionService {
  constructor(private readonly db: DataSource, private readonly servicing: ServicingClient) {}
  createPolicy(dto: CreatePolicyDto, context: CommandContext) { const configuration = validateCollectionPolicy(dto.configuration); return this.call('loan_collection.create_policy', { ...dto, configuration }, context); }
  transitionPolicy(id: string, action: 'SUBMIT'|'APPROVE'|'ACTIVATE'|'REJECT'|'RETIRE', dto: PolicyTransitionDto, context: CommandContext) { return this.call('loan_collection.transition_policy', { policyVersionId: id, action, ...dto }, context); }
  async policies() { return this.db.query(`SELECT id::text,code,version,status,country_code AS "countryCode",financing_bank_id::text AS "financingBankId",product_version_id::text AS "productVersionId",configuration,effective_from AS "effectiveFrom",effective_to AS "effectiveTo",created_by AS "createdBy",approved_by AS "approvedBy",created_at AS "createdAt" FROM loan_collection.policy_versions ORDER BY code,version DESC`); }
  async createMandate(dto: CreateMandateDto, context: CommandContext) {
    const account = await this.servicing.account(dto.accountId) as Record<string, unknown>;
    if (account.customerId !== dto.customerId || account.countryCode !== dto.countryCode || account.financingBankId !== dto.financingBankId) throw new BadRequestException('Mandate identity and lender scope do not match the loan account');
    if (!['ACTIVE','DELINQUENT'].includes(String(account.status))) throw new ConflictException('Only active or delinquent loans can receive a collection mandate');
    return this.call('loan_collection.create_mandate', dto, context);
  }
  revokeMandate(id: string, dto: RevokeMandateDto, context: CommandContext) { return this.call('loan_collection.revoke_mandate', { mandateId: id, ...dto }, context); }
  async createAttempt(dto: CreateAttemptDto, context: CommandContext) {
    const account = await this.servicing.account(dto.accountId) as Record<string, unknown>;
    if (account.currency !== dto.currency || Number(account.dpd) !== dto.dpd) throw new BadRequestException('Collection currency or DPD does not match the current loan account');
    const outstanding = ['principalOutstanding','interestOutstanding','feeOutstanding','penaltyOutstanding'].reduce((sum, key) => sum + Number(account[key] || 0), 0);
    if (Number(dto.amount) > outstanding + 0.005) throw new BadRequestException('Collection amount exceeds the current loan outstanding balance');
    return this.call('loan_collection.create_attempt', dto, context);
  }
  async recordResult(id: string, dto: AttemptResultDto, context: CommandContext) {
    const provider = await this.call('loan_collection.record_attempt_result', { attemptId: id, ...dto }, context) as Record<string, unknown>;
    if (dto.status !== 'SUCCEEDED') return { provider, servicing: null };
    try {
      const servicingResponse = await this.servicing.postAutoDebit(String(provider.accountId), { walletTransactionId: String(dto.walletTransactionId), amount: String(provider.amount), effectiveDate: dto.effectiveDate, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:servicing`, actor: 'loan-collection-service', correlationId: String(provider.correlationId) });
      const posting = await this.call('loan_collection.record_servicing_posting', { attemptId: id, posted: true, servicingResponse, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:posting` });
      return { provider, servicing: posting };
    } catch (error) {
      const failureReason = error instanceof Error ? error.message : String(error);
      const posting = await this.call('loan_collection.record_servicing_posting', { attemptId: id, posted: false, failureReason, servicingResponse: {}, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:posting` });
      return { provider, servicing: posting };
    }
  }
  resolveReconciliation(id: string, dto: ReconciliationDecisionDto, context: CommandContext) { return this.call('loan_collection.resolve_reconciliation', { caseId: id, ...dto }, context); }
  async retryServicingPosting(id: string, dto: ReconciliationRetryDto, context: CommandContext) {
    const rows = await this.db.query(`SELECT r.id::text AS "caseId",r.status,a.id::text AS "attemptId",a.account_id::text AS "accountId",a.amount::text,a.wallet_transaction_id AS "walletTransactionId",a.business_date AS "businessDate",a.correlation_id::text AS "correlationId" FROM loan_collection.reconciliation_cases r JOIN loan_collection.attempts a ON a.id=r.attempt_id WHERE r.id=$1`, [id]);
    const item = rows[0]; if (!item) throw new NotFoundException('Reconciliation case was not found');
    if (!['OPEN','INVESTIGATING','MANUAL_ACTION_REQUIRED'].includes(item.status)) throw new ConflictException('Reconciliation case is already final');
    if (!item.walletTransactionId) throw new ConflictException('A successful wallet transaction is required before retrying servicing posting');
    let servicingResponse: unknown;
    try { servicingResponse = await this.servicing.postAutoDebit(item.accountId, { walletTransactionId: item.walletTransactionId, amount: item.amount, effectiveDate: item.businessDate, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:servicing`, actor: 'loan-collection-service', correlationId: item.correlationId }); }
    catch (error) {
      const failureReason = error instanceof Error ? error.message : String(error);
      const posting = await this.call('loan_collection.record_servicing_posting', { attemptId: item.attemptId, posted: false, failureReason, servicingResponse: {}, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:posting-failed` });
      return { posting, reconciliation: null };
    }
    const posting = await this.call('loan_collection.record_servicing_posting', { attemptId: item.attemptId, posted: true, servicingResponse, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:posting` });
    const reconciliation = await this.call('loan_collection.resolve_reconciliation', { caseId: id, action: 'RESOLVE', resolution: dto.resolution, businessDate: dto.businessDate }, { ...context, idempotencyKey: `${context.idempotencyKey}:resolution` });
    return { posting, reconciliation };
  }
  async trace(accountId: string) {
    const [mandates, attempts, history, reconciliations] = await Promise.all([
      this.db.query(`SELECT id::text,channel,scope,status,consent_reference AS "consentReference",max_debit_amount::text AS "maxDebitAmount",valid_from AS "validFrom",valid_until AS "validUntil",consented_at AS "consentedAt",revoked_at AS "revokedAt" FROM loan_collection.mandates WHERE account_id=$1 ORDER BY created_at`, [accountId]),
      this.db.query(`SELECT id::text,mandate_id::text AS "mandateId",policy_version_id::text AS "policyVersionId",attempt_number AS "attemptNumber",retry_of::text AS "retryOf",trigger_type AS "triggerType",status,amount::text,currency,dpd_at_attempt AS dpd,scheduled_for AS "scheduledFor",provider,provider_reference AS "providerReference",wallet_transaction_id AS "walletTransactionId",failure_code AS "failureCode",failure_reason AS "failureReason",business_date AS "businessDate",correlation_id::text AS "correlationId",created_at AS "createdAt",completed_at AS "completedAt" FROM loan_collection.attempts WHERE account_id=$1 ORDER BY attempt_number`, [accountId]),
      this.db.query(`SELECT h.attempt_id::text AS "attemptId",h.from_status AS "fromStatus",h.to_status AS "toStatus",h.action,h.actor,h.detail,h.occurred_at AS "occurredAt",h.correlation_id::text AS "correlationId" FROM loan_collection.attempt_history h JOIN loan_collection.attempts a ON a.id=h.attempt_id WHERE a.account_id=$1 ORDER BY h.occurred_at,h.id`, [accountId]),
      this.db.query(`SELECT id::text,attempt_id::text AS "attemptId",status,discrepancy_type AS "discrepancyType",expected_amount::text AS "expectedAmount",observed_amount::text AS "observedAmount",provider_reference AS "providerReference",wallet_transaction_id AS "walletTransactionId",detail,resolution,opened_by AS "openedBy",assigned_to AS "assignedTo",resolved_by AS "resolvedBy",opened_at AS "openedAt",resolved_at AS "resolvedAt" FROM loan_collection.reconciliation_cases WHERE account_id=$1 ORDER BY opened_at`, [accountId]),
    ]);
    if (!mandates.length && !attempts.length) throw new NotFoundException('No collection history was found for the loan account');
    return { subject: { type: 'LOAN_ACCOUNT', id: accountId }, mandates, attempts, history, reconciliations };
  }
  private async call(name: string, payload: unknown, context: CommandContext) {
    try { const command = { ...context, correlationId: context.correlationId || randomUUID() }; const rows = await this.db.query(`SELECT * FROM ${name}($1::jsonb,$2::jsonb)`, [JSON.stringify(payload), JSON.stringify(command)]); return rows[0]?.result ?? rows[0]; }
    catch (error) { const dbError = error as DbError; if (dbError.code === 'P0001' || dbError.code === '23505') throw new ConflictException(dbError.message); if (['23503','23514','22P02'].includes(dbError.code || '')) throw new BadRequestException(dbError.message); throw error; }
  }
}
