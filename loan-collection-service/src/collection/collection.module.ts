import { Module } from '@nestjs/common';
import { ApiKeyGuard } from '../common/api-key.guard';
import { CollectionController } from './collection.controller';
import { CollectionService } from './collection.service';
import { ServicingClient } from './servicing.client';

@Module({ controllers: [CollectionController], providers: [CollectionService, ServicingClient, ApiKeyGuard] })
export class CollectionModule {}
