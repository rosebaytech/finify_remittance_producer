import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

@Injectable()
export class IdentityService {
  constructor(private readonly config: ConfigService) {}
  snapshot(mobile: string, nationalId: string, dateOfBirth: string, businessDate: string) {
    const normalizedMobile = mobile.replace(/\D/g,'');
    const normalizedNationalId = nationalId.trim().toUpperCase().replace(/\s+/g,'');
    if (normalizedMobile.length < 7) throw new Error('Mobile number is invalid');
    if (normalizedNationalId.length < 4) throw new Error('National identity number is invalid');
    return {
      mobileHash: this.hash(`MOBILE:${normalizedMobile}`), nationalIdHash: this.hash(`NIN:${normalizedNationalId}`),
      maskedMobile: `${'*'.repeat(Math.max(0,normalizedMobile.length-4))}${normalizedMobile.slice(-4)}`,
      maskedNationalId: `${'*'.repeat(Math.max(0,normalizedNationalId.length-4))}${normalizedNationalId.slice(-4)}`,
      ageYears: this.age(dateOfBirth,businessDate),
    };
  }
  private hash(value:string){const key=this.config.get<string>('ORIGINATION_IDENTITY_HASH_KEY')||'local-development-only-change-me'; return createHmac('sha256',key).update(value).digest('hex');}
  private age(dobValue:string,asOfValue:string){const dob=new Date(`${dobValue}T00:00:00Z`);const asOf=new Date(`${asOfValue}T00:00:00Z`);
    if(Number.isNaN(dob.getTime())||Number.isNaN(asOf.getTime())||dob>asOf)throw new Error('Date of birth is invalid');
    let age=asOf.getUTCFullYear()-dob.getUTCFullYear(); if(asOf.getUTCMonth()<dob.getUTCMonth()||(asOf.getUTCMonth()===dob.getUTCMonth()&&asOf.getUTCDate()<dob.getUTCDate()))age-=1; return age;}
}
