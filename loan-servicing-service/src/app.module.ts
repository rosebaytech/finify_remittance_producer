import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './config/database.module';
import { HealthController } from './health.controller';
import { ServicingModule } from './servicing/servicing.module';
@Module({imports:[ConfigModule.forRoot({isGlobal:true}),DatabaseModule,ServicingModule],controllers:[HealthController]}) export class AppModule{}
