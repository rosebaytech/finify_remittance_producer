import { BadRequestException, Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard } from '../common/api-key.guard';
import { AttemptResultDto, CreateAttemptDto, CreateMandateDto, CreatePolicyDto, PolicyTransitionDto, ReconciliationDecisionDto, ReconciliationRetryDto, RevokeMandateDto } from './collection.dto';
import { CollectionService } from './collection.service';

@ApiTags('loan-collections') @ApiSecurity('api-key') @UseGuards(ApiKeyGuard) @Controller('v1')
export class CollectionController {
  constructor(private readonly service: CollectionService) {}
  @Get('collection-policies') policies() { return this.service.policies(); }
  @Post('collection-policies') createPolicy(@Body() dto: CreatePolicyDto, @Headers() headers: Record<string,string>) { return this.service.createPolicy(dto, this.context(headers)); }
  @Post('collection-policies/:id/:action') transitionPolicy(@Param('id', ParseUUIDPipe) id: string, @Param('action') raw: string, @Body() dto: PolicyTransitionDto, @Headers() headers: Record<string,string>) {
    const action = raw.toUpperCase(); if (!['SUBMIT','APPROVE','ACTIVATE','REJECT','RETIRE'].includes(action)) throw new BadRequestException('Unsupported collection-policy transition');
    return this.service.transitionPolicy(id, action as 'SUBMIT'|'APPROVE'|'ACTIVATE'|'REJECT'|'RETIRE', dto, this.context(headers));
  }
  @Post('collection-mandates') mandate(@Body() dto: CreateMandateDto, @Headers() headers: Record<string,string>) { return this.service.createMandate(dto, this.context(headers)); }
  @Post('collection-mandates/:id/revoke') revokeMandate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RevokeMandateDto, @Headers() headers: Record<string,string>) { return this.service.revokeMandate(id, dto, this.context(headers)); }
  @Post('collection-attempts') attempt(@Body() dto: CreateAttemptDto, @Headers() headers: Record<string,string>) { return this.service.createAttempt(dto, this.context(headers)); }
  @Post('collection-attempts/:id/result') result(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AttemptResultDto, @Headers() headers: Record<string,string>) { return this.service.recordResult(id, dto, this.context(headers)); }
  @Post('collection-reconciliations/:id/decision') reconciliationDecision(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReconciliationDecisionDto, @Headers() headers: Record<string,string>) { return this.service.resolveReconciliation(id, dto, this.context(headers)); }
  @Post('collection-reconciliations/:id/retry-servicing') retryServicing(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReconciliationRetryDto, @Headers() headers: Record<string,string>) { return this.service.retryServicingPosting(id, dto, this.context(headers)); }
  @Get('loan-accounts/:id/collection-trace') trace(@Param('id', ParseUUIDPipe) id: string) { return this.service.trace(id); }
  private context(headers: Record<string,string>) { const idempotencyKey = headers['idempotency-key']?.trim(), actor = headers['x-actor-id']?.trim(); if (!idempotencyKey || !actor) throw new BadRequestException('idempotency-key and x-actor-id headers are required'); return { idempotencyKey, actor, correlationId: headers['x-correlation-id'], causationId: headers['x-causation-id'] }; }
}
