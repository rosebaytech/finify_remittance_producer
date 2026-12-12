import { Module } from '@nestjs/common';
import { ApiKeyGuard } from '../common/api-key.guard';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';

@Module({ controllers: [ScheduleController], providers: [ScheduleService, ApiKeyGuard] })
export class ScheduleModule {}
