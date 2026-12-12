import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

async function jsonRequest(url:string, options:RequestInit){
  const response=await fetch(url,options); const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new BadGatewayException({message:'Dependent service rejected the request',status:response.status,details:body}); return body;
}

@Injectable() export class ProductClient {
  constructor(private readonly config:ConfigService){}
  getVersion(id:string){const base=this.config.get<string>('LENDER_PRODUCT_SERVICE_URL','http://localhost:5007');
    return jsonRequest(`${base}/v1/product-versions/${id}`,{headers:{'x-api-key':this.config.get<string>('LENDER_PRODUCT_ADMIN_API_KEY','')}});}
}
@Injectable() export class CalculationClient {
  constructor(private readonly config:ConfigService){}
  getCalculation(id:string){const base=this.config.get<string>('CALCULATION_SERVICE_URL','http://localhost:5008');
    return jsonRequest(`${base}/v1/calculations/${id}`,{headers:{'x-api-key':this.config.get<string>('CALCULATION_API_KEY','')}});}
}
@Injectable() export class CreditRuleClient {
  constructor(private readonly config:ConfigService){}
  evaluate(payload:unknown){const base=this.config.get<string>('CREDIT_RULE_SERVICE_URL','http://localhost:5005');
    return jsonRequest(`${base}/v1/credit-decisions/evaluate`,{method:'POST',headers:{'content-type':'application/json','x-api-key':this.config.get<string>('CREDIT_RULE_EVALUATION_API_KEY','')},body:JSON.stringify(payload)});}
}
