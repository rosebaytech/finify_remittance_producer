import { IsArray,IsDateString,IsIn,IsNumberString,IsObject,IsOptional,IsString,IsUUID,Length } from 'class-validator';
export class CreateAccountDto{@IsUUID() applicationId:string;@IsUUID() offerId:string;@IsObject() allocationPolicy:Record<string,unknown>;@IsDateString() businessDate:string;}
export class DisbursementDto{@IsString() sourceWalletId:string;@IsString() destinationWalletId:string;@IsNumberString() grossAmount:string;@IsNumberString() disbursementCharge:string;@IsDateString() businessDate:string;}
export class TransferResultDto{@IsIn(['SUCCEEDED','FAILED','STATUS_UNKNOWN']) status:string;@IsOptional()@IsString() externalReference?:string;@IsOptional()@IsString()@Length(1,500) failureReason?:string;@IsDateString() businessDate:string;}
export class RetryDto{@IsString()@Length(1,500) reason:string;@IsDateString() businessDate:string;}
export class BusinessDateDto{@IsDateString() businessDate:string;}
export class RepaymentDto{@IsIn(['MANUAL','AUTO_DEBIT','RECOVERY']) source:string;@IsString() walletTransactionId:string;@IsNumberString() amount:string;@IsDateString() effectiveDate:string;@IsDateString() businessDate:string;}
export class ChargeDto{@IsIn(['FEE','PENALTY','RECOVERY_COST','TAX']) component:string;@IsString() code:string;@IsNumberString() amount:string;@IsOptional()@IsUUID() instalmentId?:string;@IsDateString() businessDate:string;@IsString() reason:string;}
export class RecommendWriteOffDto{@IsArray() components:Array<{component:string;amount:string}>;@IsString()@Length(1,500) reason:string;@IsDateString() businessDate:string;}
export class DecisionDto{@IsString()@Length(1,500) reason:string;@IsDateString() businessDate:string;}
export class PrepaymentDto{@IsUUID() calculationId:string;@IsString() walletTransactionId:string;@IsNumberString() amount:string;@IsDateString() effectiveDate:string;@IsDateString() businessDate:string;}
export class SettlementQuoteDto{@IsNumberString() earlySettlementFee:string;@IsNumberString() interestRebate:string;@IsNumberString() waiverAmount:string;@IsNumberString() confirmedUnallocatedFunds:string;@IsDateString() validUntil:string;@IsObject() policySnapshot:Record<string,unknown>;@IsOptional()@IsString() approvalReference?:string;@IsDateString() businessDate:string;}
export class CompleteSettlementDto{@IsString() walletTransactionId:string;@IsNumberString() amount:string;@IsDateString() effectiveDate:string;@IsDateString() businessDate:string;}
export class AccountingResultDto{@IsIn(['POSTED','FAILED','RETRY_SCHEDULED']) status:string;@IsOptional()@IsString() externalJournalId?:string;@IsOptional()@IsString()@Length(1,500) failureReason?:string;@IsOptional()@IsDateString() nextRetryAt?:string;@IsDateString() businessDate:string;}
