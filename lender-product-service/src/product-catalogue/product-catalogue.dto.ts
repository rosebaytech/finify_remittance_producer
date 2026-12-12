import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export enum ProductFamilyCode {
  HPA = 'HPA',
  CONSUMER_CASH = 'CONSUMER_CASH',
  SCHOOL_FEES = 'SCHOOL_FEES',
  LPG_FINANCE = 'LPG_FINANCE',
  PURPOSE_FINANCE = 'PURPOSE_FINANCE',
  SME_TERM = 'SME_TERM',
  INVOICE_FINANCE = 'INVOICE_FINANCE',
  DEALER_FINANCE = 'DEALER_FINANCE',
  STOCK_FINANCE = 'STOCK_FINANCE',
  REVOLVING_CREDIT = 'REVOLVING_CREDIT',
}

export enum CalculationStrategy {
  REDUCING_BALANCE = 'REDUCING_BALANCE',
  FLAT = 'FLAT',
  ZERO_INTEREST = 'ZERO_INTEREST',
  SIMPLE_INTEREST = 'SIMPLE_INTEREST',
}

export enum InstalmentMethod {
  EQUAL_INSTALMENT = 'EQUAL_INSTALMENT',
  EQUAL_PRINCIPAL = 'EQUAL_PRINCIPAL',
  INTEREST_ONLY = 'INTEREST_ONLY',
  BULLET = 'BULLET',
}

export enum QuotePeriod {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  ANNUAL = 'ANNUAL',
}

export enum RepaymentFrequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  FORTNIGHTLY = 'FORTNIGHTLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMI_MONTHLY = 'SEMI_MONTHLY',
  ANNUAL = 'ANNUAL',
}

export class CreateBankDto {
  @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{1,39}$/) code: string;
  @IsString() @Length(2, 160) name: string;
  @IsString() @Matches(/^[A-Z]{2}$/) countryCode: string;
  @IsString() @Length(1, 120) legalEntityRef: string;
}

export class CreateProductDto {
  @IsUUID() financingBankId: string;
  @IsEnum(ProductFamilyCode) familyCode: ProductFamilyCode;
  @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{1,49}$/) code: string;
  @IsString() @Length(2, 160) name: string;
  @IsString() @Matches(/^[A-Z]{3}$/) currency: string;
}

export class CalculationConfigurationDto {
  @IsString() @Matches(/^(HPA_TERM|TERM_LOAN)_V[0-9]+$/) formulaVersion: string;
  @IsEnum(CalculationStrategy) strategy: CalculationStrategy;
  @IsEnum(InstalmentMethod) instalmentMethod: InstalmentMethod;
  @IsEnum(QuotePeriod) quotePeriod: QuotePeriod;
  @IsNumberString() quotedRate: string;
  @IsInt() @Min(1) @Max(600) termCount: number;
  @IsEnum(RepaymentFrequency) repaymentFrequency: RepaymentFrequency;
  @IsNumberString() minimumDepositPercentage: string;
  @IsBoolean() balloonAllowed: boolean;
  @IsNumberString() maximumBalloonPercentage: string;
  @IsString() @IsNotEmpty() dayCountConvention: string;
  @IsString() @IsNotEmpty() roundingMode: string;
  @IsOptional() @IsInt() @Min(0) @Max(600) interestFreeInstalments?: number;
}

export class PolicyVersionReferencesDto {
  @IsString() @IsNotEmpty() creditRule: string;
  @IsString() @IsNotEmpty() feeAndCharge: string;
  @IsString() @IsNotEmpty() repaymentAllocation: string;
  @IsString() @IsNotEmpty() delinquency: string;
  @IsString() @IsNotEmpty() settlement: string;
  @IsString() @IsNotEmpty() collateral: string;
  @IsString() @IsNotEmpty() treasury: string;
  @IsString() @IsNotEmpty() accounting: string;
}

export class ProductVersionConfigurationDto {
  @ValidateNested()
  @Type(() => CalculationConfigurationDto)
  calculation: CalculationConfigurationDto;

  @ValidateNested()
  @Type(() => PolicyVersionReferencesDto)
  policyVersions: PolicyVersionReferencesDto;

  @IsObject() walletRouting: Record<string, unknown>;
  @IsObject() feesAndCharges: Record<string, unknown>;
}

export class CreateProductVersionDto {
  @IsDateString() effectiveFrom: string;
  @IsOptional() @IsDateString() effectiveTo?: string;
  @ValidateNested()
  @Type(() => ProductVersionConfigurationDto)
  configuration: ProductVersionConfigurationDto;
}

export class TransitionProductVersionDto {
  @IsOptional() @IsString() @Length(1, 500) reason?: string;
}
