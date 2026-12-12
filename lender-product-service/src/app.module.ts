import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './config/database.module';
import { HealthController } from './health.controller';
import { ProductCatalogueModule } from './product-catalogue/product-catalogue.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    ProductCatalogueModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
