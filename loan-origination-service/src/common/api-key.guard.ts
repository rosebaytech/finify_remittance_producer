import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
@Injectable() export class ApiKeyGuard implements CanActivate {
  constructor(private readonly config:ConfigService){}
  canActivate(context:ExecutionContext){const expected=this.config.get<string>('ORIGINATION_API_KEY');
    const prod=['prod','production'].includes(String(this.config.get('NODE_MODE')||this.config.get('NODE_ENV')||'development').toLowerCase());
    if(!expected&&!prod)return true; const supplied=context.switchToHttp().getRequest<Request>().header('x-api-key');
    if(!expected||supplied!==expected)throw new UnauthorizedException('A valid x-api-key header is required'); return true;}
}
