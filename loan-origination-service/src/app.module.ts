import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './config/database.module';
import { HealthController } from './health.controller';
import { OriginationModule } from './origination/origination.module';

@Module({ imports:[ConfigModule.forRoot({isGlobal:true}),DatabaseModule,OriginationModule], controllers:[HealthController] })
export class AppModule {}
