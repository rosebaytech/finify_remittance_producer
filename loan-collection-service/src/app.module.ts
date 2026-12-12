import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CollectionModule } from './collection/collection.module';
import { DatabaseModule } from './config/database.module';
import { HealthController } from './health.controller';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, CollectionModule], controllers: [HealthController] })
export class AppModule {}
