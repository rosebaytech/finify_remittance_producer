import { IsBoolean, IsDateString, IsIn, IsInt, IsNumberString, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Min } from 'class-validator';

export class CreatePolicyDto {
  @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{1,79}$/) code: string;
  @Matches(/^[A-Z]{2}$/) countryCode: string;
  @IsUUID() financingBankId: string;
  @IsOptional() @IsUUID() productVersionId?: string;
  @IsObject() configuration: Record<string, unknown>;
  @IsDateString() effectiveFrom: string;
  @IsOptional() @IsDateString() effectiveTo?: string;
  @IsDateString() businessDate: string;
}
export class PolicyTransitionDto { @IsString() @Length(1, 500) reason: string; @IsDateString() businessDate: string; }
export class CreateMandateDto {
  @IsUUID() accountId: string; @IsString() customerId: string; @Matches(/^[A-Z]{2}$/) countryCode: string; @IsUUID() financingBankId: string;
  @IsIn(['WALLET_AUTO_DEBIT','BANK_DEBIT','CARD','MOBILE_MONEY']) channel: string;
  @IsString() walletOrAccountRef: string; @IsIn(['CURRENT_LOAN','ALL_CUSTOMER_LOANS']) scope: string;
  @IsString() consentReference: string; @IsObject() consentSnapshot: Record<string, unknown>;
  @IsOptional() @IsNumberString() maxDebitAmount?: string; @IsDateString() validFrom: string; @IsOptional() @IsDateString() validUntil?: string;
  @IsDateString() consentedAt: string; @IsDateString() businessDate: string;
}
export class CreateAttemptDto {
  @IsUUID() accountId: string; @IsOptional() @IsUUID() instalmentId?: string; @IsUUID() mandateId: string; @IsUUID() policyVersionId: string;
  @IsOptional() @IsUUID() retryOf?: string; @IsIn(['DUE_DATE','DPD_BAND','MANUAL','PROMISE_TO_PAY','RECOVERY']) triggerType: string;
  @IsNumberString() amount: string; @Matches(/^[A-Z]{3}$/) currency: string; @IsInt() @Min(0) dpd: number;
  @IsDateString() scheduledFor: string; @IsObject() balanceSnapshot: Record<string, unknown>; @IsDateString() businessDate: string;
}
export class AttemptResultDto {
  @IsIn(['SUCCEEDED','FAILED','STATUS_UNKNOWN','CANCELLED']) status: string;
  @IsOptional() @IsString() provider?: string; @IsOptional() @IsString() providerReference?: string;
  @IsOptional() @IsString() walletTransactionId?: string; @IsOptional() @IsString() failureCode?: string;
  @IsOptional() @IsString() @Length(1,500) failureReason?: string; @IsOptional() @IsObject() balanceSnapshot?: Record<string, unknown>;
  @IsDateString() effectiveDate: string; @IsDateString() businessDate: string;
}
export class RevokeMandateDto { @IsString() @Length(1,500) reason: string; @IsDateString() businessDate: string; }
export class ReconciliationDecisionDto {
  @IsIn(['RESOLVE','REQUIRE_MANUAL_ACTION','CANCEL']) action: string;
  @IsString() @Length(1,500) resolution: string;
  @IsOptional() @IsNumberString() observedAmount?: string;
  @IsOptional() @IsString() assignedTo?: string;
  @IsDateString() businessDate: string;
}
export class ReconciliationRetryDto { @IsString() @Length(1,500) resolution: string; @IsDateString() businessDate: string; }
