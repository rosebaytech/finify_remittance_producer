import {
  IsDateString, IsEnum, IsInt, IsNumberString, IsOptional, IsString, IsUUID,
  Matches, Max, Min,
} from 'class-validator';

export enum CalculationStrategy { REDUCING_BALANCE='REDUCING_BALANCE', FLAT='FLAT', ZERO_INTEREST='ZERO_INTEREST' }
export enum InstalmentMethod { EQUAL_INSTALMENT='EQUAL_INSTALMENT', EQUAL_PRINCIPAL='EQUAL_PRINCIPAL' }
export enum QuotePeriod { DAILY='DAILY', MONTHLY='MONTHLY', ANNUAL='ANNUAL' }
export enum RepaymentFrequency { DAILY='DAILY', WEEKLY='WEEKLY', FORTNIGHTLY='FORTNIGHTLY', MONTHLY='MONTHLY', QUARTERLY='QUARTERLY' }
export enum RoundingMode { HALF_UP='HALF_UP', HALF_EVEN='HALF_EVEN', DOWN='DOWN', UP='UP' }

export class CalculateScheduleDto {
  @IsUUID() productVersionId: string;
  @IsString() @Matches(/^HPA_TERM_V[0-9]+$/) formulaVersion: string;
  @IsString() @Matches(/^[A-Z]{2}$/) countryCode: string;
  @IsUUID() financingBankId: string;
  @IsString() @Matches(/^[A-Z]{3}$/) currency: string;
  @IsDateString() businessDate: string;
  @IsInt() @Min(0) @Max(4) currencyScale: number;
  @IsInt() @Min(4) @Max(18) calculationScale: number;
  @IsNumberString() financedAmount: string;
  @IsNumberString() quotedRate: string;
  @IsEnum(QuotePeriod) quotePeriod: QuotePeriod;
  @IsEnum(CalculationStrategy) strategy: CalculationStrategy;
  @IsEnum(InstalmentMethod) instalmentMethod: InstalmentMethod;
  @IsInt() @Min(1) @Max(600) termCount: number;
  @IsEnum(RepaymentFrequency) repaymentFrequency: RepaymentFrequency;
  @IsDateString() firstDueDate: string;
  @IsOptional() @IsNumberString() balloonAmount?: string;
  @IsString() @Matches(/^FIXED_PERIODIC$/) dayCountConvention: string;
  @IsEnum(RoundingMode) roundingMode: RoundingMode;
}
