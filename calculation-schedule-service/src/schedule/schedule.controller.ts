import { BadRequestException, Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiKeyGuard } from '../common/api-key.guard';
import { CalculateScheduleDto } from './schedule.dto';
import { ScheduleService } from './schedule.service';

@ApiTags('calculation-schedules')
@ApiSecurity('api-key')
@UseGuards(ApiKeyGuard)
@Controller('v1')
export class ScheduleController {
  constructor(private readonly service: ScheduleService) {}

  @Post('schedules/calculate')
  calculate(
    @Body() dto: CalculateScheduleDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
    @Headers('x-causation-id') causationId?: string,
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException('idempotency-key header is required');
    return this.service.calculate(dto, { idempotencyKey: idempotencyKey.trim(), correlationId, causationId });
  }

  @Get('calculations/:id')
  get(@Param('id', ParseUUIDPipe) id: string) { return this.service.getCalculation(id); }

  @Get('calculations/:id/trace')
  trace(@Param('id', ParseUUIDPipe) id: string) { return this.service.getTrace(id); }
}
