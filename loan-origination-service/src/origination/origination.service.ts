import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CalculationClient, CreditRuleClient, ProductClient } from './integration.clients';
import { IdentityService } from './identity.service';
import { CancelApplicationDto, CreateApplicationDto, CreateOfferDto, CreditDecisionRequestDto, TransitionDto } from './origination.dto';

type Context={idempotencyKey:string;correlationId?:string;causationId?:string;actor:string};
type DbError=Error&{code?:string};
@Injectable() export class OriginationService {
  constructor(private readonly db:DataSource,private readonly identity:IdentityService,private readonly products:ProductClient,
    private readonly calculations:CalculationClient,private readonly credit:CreditRuleClient){}

  async create(dto:CreateApplicationDto,ctx:Context){
    let identity; try{identity=this.identity.snapshot(dto.mobileNumber,dto.nationalId,dto.dateOfBirth,dto.businessDate);}catch(e){throw new BadRequestException(e instanceof Error?e.message:String(e));}
    const product:any=await this.products.getVersion(dto.productVersionId);
    if(product.status!=='ACTIVE')throw new ConflictException('The selected product version is not active');
    if(product.countryCode!==dto.countryCode||product.currency!==dto.currency)throw new BadRequestException('Application country/currency does not match product version');
    const payload={...dto,mobileNumber:undefined,nationalId:undefined,...identity,productSnapshot:product};
    return this.callFunction('loan_origination.create_application',payload,{...ctx,correlationId:ctx.correlationId||randomUUID()});
  }

  async submit(id:string,dto:TransitionDto,ctx:Context){return this.callFunction('loan_origination.submit_application',{applicationId:id,...dto},{...ctx,correlationId:ctx.correlationId||randomUUID()});}

  async requestDecision(id:string,dto:CreditDecisionRequestDto,ctx:Context){
    const application:any=await this.get(id); if(application.status!=='UNDER_REVIEW')throw new ConflictException('Application must be under review');
    const signals=await this.db.query(`SELECT code,value FROM loan_origination.application_risk_signals WHERE application_id=$1`,[id]);
    const facts=Object.fromEntries(signals.map((s:any)=>[s.code,s.value]));
    const decisionInputs={...dto.decisionInputs,ageYears:application.ageYears,
      sameNinDifferentMobile:Boolean(facts.SAME_NIN_DIFFERENT_MOBILE),sameMobileDifferentNin:Boolean(facts.SAME_MOBILE_DIFFERENT_NIN),
      applicationsToday:Number(facts.APPLICATIONS_TODAY||0),applications30Days:Number(facts.APPLICATIONS_30_DAYS||0)};
    const decision:any=await this.credit.evaluate({customerId:application.customerId,applicationId:id,productId:application.productCode,
      currency:application.currency,requestedAmount:Number(application.requestedAmount),aiResult:dto.aiResult,
      scoreProviderCode:dto.scoreProviderCode,decisionInputs});
    return this.callFunction('loan_origination.record_credit_decision',{applicationId:id,decision},{...ctx,correlationId:ctx.correlationId||application.correlationId});
  }

  async createOffer(id:string,dto:CreateOfferDto,ctx:Context){
    const application:any=await this.get(id); if(application.status!=='APPROVED')throw new ConflictException('Application must be approved');
    const calculation:any=await this.calculations.getCalculation(dto.calculationId);
    if(calculation.productVersionId!==application.productVersionId||calculation.financingBankId!==dto.financingBankId||calculation.currency!==application.currency)
      throw new BadRequestException('Calculation does not match the approved application and bank');
    return this.callFunction('loan_origination.create_offer',{applicationId:id,...dto,calculationSnapshot:calculation},{...ctx,correlationId:ctx.correlationId||application.correlationId});
  }

  async acceptOffer(applicationId:string,offerId:string,dto:TransitionDto,ctx:Context){return this.callFunction('loan_origination.accept_offer',{applicationId,offerId,...dto},{...ctx,correlationId:ctx.correlationId||randomUUID()});}

  async cancel(id:string,dto:CancelApplicationDto,ctx:Context){return this.callFunction('loan_origination.cancel_application',{applicationId:id,...dto},{...ctx,correlationId:ctx.correlationId||randomUUID()});}

  async get(id:string){const rows=await this.db.query(`SELECT id::text,application_number AS "applicationNumber",customer_id AS "customerId",product_version_id::text AS "productVersionId",product_code AS "productCode",country_code AS "countryCode",currency,requested_amount::text AS "requestedAmount",channel,status,age_years AS "ageYears",masked_mobile AS "maskedMobile",masked_national_id AS "maskedNationalId",product_snapshot AS "productSnapshot",correlation_id::text AS "correlationId",business_date AS "businessDate",submitted_business_date AS "submittedBusinessDate",created_at AS "createdAt",updated_at AS "updatedAt" FROM loan_origination.applications WHERE id=$1`,[id]);
    if(!rows[0])throw new NotFoundException('Application was not found'); return rows[0];}

  async trace(id:string){const app=await this.get(id); const [history,signals,decisions,offers]=await Promise.all([
    this.db.query(`SELECT from_status AS "fromStatus",to_status AS "toStatus",action,actor,reason,business_date AS "businessDate",occurred_at AS "occurredAt",correlation_id::text AS "correlationId" FROM loan_origination.application_history WHERE application_id=$1 ORDER BY occurred_at,id`,[id]),
    this.db.query(`SELECT code,value,detected_at AS "detectedAt" FROM loan_origination.application_risk_signals WHERE application_id=$1 ORDER BY code`,[id]),
    this.db.query(`SELECT credit_execution_id::text AS "creditExecutionId",outcome,policy_code AS "policyCode",policy_version AS "policyVersion",decision_snapshot AS "decisionSnapshot",created_at AS "createdAt" FROM loan_origination.credit_decisions WHERE application_id=$1 ORDER BY created_at`,[id]),
    this.db.query(`SELECT id::text,status,financing_bank_id::text AS "financingBankId",product_version_id::text AS "productVersionId",calculation_id::text AS "calculationId",approved_amount::text AS "approvedAmount",currency,collateral_conditions AS "collateralConditions",wallet_routing AS "walletRouting",calculation_snapshot AS "calculationSnapshot",product_snapshot AS "productSnapshot",expires_at AS "expiresAt",accepted_at AS "acceptedAt" FROM loan_origination.offers WHERE application_id=$1 ORDER BY created_at`,[id])]);
    return {subject:{type:'LOAN_APPLICATION',id},correlationId:(app as any).correlationId,application:app,history,signals,decisions,offers};}

  private async callFunction(name:string,payload:unknown,context:Context){try{const rows=await this.db.query(`SELECT * FROM ${name}($1::jsonb,$2::jsonb)`,[JSON.stringify(payload),JSON.stringify(context)]);return rows[0]?.result??rows[0];}
    catch(e){const error=e as DbError;if(error.code==='P0001'||error.code==='23505')throw new ConflictException(error.message);if(['23503','23514','22P02'].includes(error.code||''))throw new BadRequestException(error.message);throw e;}}
}
