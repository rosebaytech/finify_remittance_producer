import { Module } from '@nestjs/common';
import { ApiKeyGuard } from '../common/api-key.guard';
import { IdentityService } from './identity.service';
import { CalculationClient, CreditRuleClient, ProductClient } from './integration.clients';
import { OriginationController } from './origination.controller';
import { OriginationService } from './origination.service';
@Module({controllers:[OriginationController],providers:[OriginationService,IdentityService,ProductClient,CalculationClient,CreditRuleClient,ApiKeyGuard]}) export class OriginationModule {}
