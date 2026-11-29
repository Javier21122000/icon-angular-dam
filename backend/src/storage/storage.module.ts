import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { StorageCleanupService } from './cleanup/storage-cleanup.service.js';
import { StorageDeletion } from './cleanup/storage-deletion.entity.js';
import { LocalStorageService } from './local-storage.service.js';
import { StorageService } from './storage.service.js';
import { SupabaseStorageService } from './supabase-storage.service.js';

/**
 * Provider scelto con STORAGE_PROVIDER:
 * - `local`: filesystem (sviluppo e test);
 * - `supabase`: bucket privato Supabase (deploy). Il filesystem dei servizi
 *   gratuiti di Render è temporaneo: in produzione `local` è rifiutato.
 */
@Module({
  imports: [TypeOrmModule.forFeature([StorageDeletion])],
  providers: [
    StorageCleanupService,
    {
      provide: StorageService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => {
        if (config.get('STORAGE_PROVIDER', { infer: true }) === 'supabase') {
          return new SupabaseStorageService({
            url: config.get('SUPABASE_URL', { infer: true }) ?? '',
            serviceRoleKey:
              config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true }) ?? '',
            bucket: config.get('STORAGE_BUCKET', { infer: true }) ?? '',
            timeoutMs: config.get('STORAGE_TIMEOUT_MS', { infer: true }),
          });
        }
        return new LocalStorageService(
          config.get('STORAGE_LOCAL_DIR', { infer: true }),
        );
      },
    },
  ],
  exports: [StorageService, StorageCleanupService],
})
export class StorageModule {}
