import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { LocalStorageService } from './local-storage.service.js';
import { StorageService } from './storage.service.js';

@Module({
  providers: [
    {
      provide: StorageService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        // unico provider per ora; il bucket remoto si aggiungerà per il deploy
        return new LocalStorageService(
          config.get('STORAGE_LOCAL_DIR', { infer: true }),
        );
      },
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
