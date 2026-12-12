import { IsDateString, IsIn, IsNumberString, IsObject, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

export class CreateApplicationDto {
  @IsString() @Length(1,100) customerId:string;
  @IsUUID() productVersionId:string;
  @IsNumberString() requestedAmount:string;
  @IsString() @Matches(/^[A-Z]{3}$/) currency:string;
  @IsString() @Matches(/^[A-Z]{2}$/) countryCode:string;
  @IsIn(['APP','USSD','WEB','API','AGENT']) channel:string;
  @IsString() mobileNumber:string;
  @IsString() nationalId:string;
  @IsDateString() dateOfBirth:string;
  @IsDateString() businessDate:string;
}
export class CreditDecisionRequestDto {
  @IsObject() decisionInputs:Record<string,unknown>;
  @IsOptional() @IsObject() aiResult?:Record<string,unknown>;
  @IsOptional() @IsString() scoreProviderCode?:string;
}
export class CreateOfferDto {
  @IsUUID() financingBankId:string;
  @IsUUID() calculationId:string;
  @IsNumberString() approvedAmount:string;
  @IsDateString() expiresAt:string;
  @IsObject() collateralConditions:Record<string,unknown>;
  @IsObject() walletRouting:Record<string,unknown>;
}
export class TransitionDto {
  @IsDateString() businessDate:string;
  @IsOptional() @IsString() @Length(1,500) reason?:string;
}
export class CancelApplicationDto {
  @IsDateString() businessDate:string;
  @IsString() @Length(1,500) reason:string;
}
