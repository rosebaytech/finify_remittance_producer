import { BadRequestException, Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard } from '../common/api-key.guard';
import { CancelApplicationDto, CreateApplicationDto, CreateOfferDto, CreditDecisionRequestDto, TransitionDto } from './origination.dto';
import { OriginationService } from './origination.service';

@ApiTags('loan-origination') @ApiSecurity('api-key') @UseGuards(ApiKeyGuard) @Controller('v1/applications')
export class OriginationController {
  constructor(private readonly service:OriginationService){}
  @Post() create(@Body() dto:CreateApplicationDto,@Headers() headers:Record<string,string>){return this.service.create(dto,this.context(headers));}
  @Post(':id/submit') submit(@Param('id',ParseUUIDPipe) id:string,@Body() dto:TransitionDto,@Headers() h:Record<string,string>){return this.service.submit(id,dto,this.context(h));}
  @Post(':id/credit-decision') decide(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CreditDecisionRequestDto,@Headers() h:Record<string,string>){return this.service.requestDecision(id,dto,this.context(h));}
  @Post(':id/offers') offer(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CreateOfferDto,@Headers() h:Record<string,string>){return this.service.createOffer(id,dto,this.context(h));}
  @Post(':id/offers/:offerId/accept') accept(@Param('id',ParseUUIDPipe) id:string,@Param('offerId',ParseUUIDPipe) offerId:string,@Body() dto:TransitionDto,@Headers() h:Record<string,string>){return this.service.acceptOffer(id,offerId,dto,this.context(h));}
  @Post(':id/cancel') cancel(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CancelApplicationDto,@Headers() h:Record<string,string>){return this.service.cancel(id,dto,this.context(h));}
  @Get(':id') get(@Param('id',ParseUUIDPipe) id:string){return this.service.get(id);}
  @Get(':id/trace') trace(@Param('id',ParseUUIDPipe) id:string){return this.service.trace(id);}
  private context(h:Record<string,string>){const key=h['idempotency-key']?.trim(),actor=h['x-actor-id']?.trim();if(!key)throw new BadRequestException('idempotency-key header is required');if(!actor)throw new BadRequestException('x-actor-id header is required');return{idempotencyKey:key,actor,correlationId:h['x-correlation-id'],causationId:h['x-causation-id']};}
}
