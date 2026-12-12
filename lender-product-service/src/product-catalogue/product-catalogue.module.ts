import { Module } from '@nestjs/common';
import { AdminApiKeyGuard } from '../common/admin-api.guard';
import { ProductCatalogueController } from './product-catalogue.controller';
import { ProductCatalogueService } from './product-catalogue.service';

@Module({
  controllers: [ProductCatalogueController],
  providers: [ProductCatalogueService, AdminApiKeyGuard],
})
export class ProductCatalogueModule {}
