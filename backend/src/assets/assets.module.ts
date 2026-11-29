import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { StorageModule } from '../storage/storage.module.js';
import { AssetAnalysisService } from './analysis/asset-analysis.service.js';
import { AssetsController } from './assets.controller.js';
import { AssetDeletionService } from './deletion/asset-deletion.service.js';
import { AssetsService } from './assets.service.js';
import { Asset } from './entities/asset.entity.js';
import { ImageProcessorService } from './image/image-processor.service.js';
import { AssetMediaController } from './media/asset-media.controller.js';
import { MediaUrlService } from './media/media-url.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Asset]),
    StorageModule,
    AiModule,
    // memoryStorage (default senza `dest`): il file passa dalla validazione
    // prima di toccare lo storage. Oltre MAX_UPLOAD_BYTES → 413 FILE_TOO_LARGE.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        limits: {
          fileSize: config.get('MAX_UPLOAD_BYTES', { infer: true }),
          files: 1,
          fields: 5,
          parts: 6,
        },
        // nomi file con accenti: busboy usa latin1 se il client non dichiara il charset
        defParamCharset: 'utf8',
      }),
    }),
  ],
  controllers: [AssetsController, AssetMediaController],
  providers: [
    AssetsService,
    AssetAnalysisService,
    AssetDeletionService,
    ImageProcessorService,
    MediaUrlService,
  ],
})
export class AssetsModule {}
