import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, Repository } from 'typeorm';
import { AiService } from '../../ai/ai.service.js';
import { StorageCleanupService } from '../../storage/cleanup/storage-cleanup.service.js';
import { AnalysisErrors } from '../analysis/analysis-errors.js';
import { AssetErrors } from '../asset-errors.js';
import { AiStatus } from '../entities/asset-status.enum.js';
import { Asset } from '../entities/asset.entity.js';

/**
 * Eliminazione definitiva di una foto (diversa da "Scartata", che è solo uno
 * stato di revisione):
 * 1. in un'unica transazione: DELETE condizionato al proprietario e
 *    all'assenza di un'analisi AI in corso, e accodamento delle tre chiavi di
 *    storage (originale, thumbnail, preview);
 * 2. dopo il commit: rimozione degli oggetti; se lo storage fallisce restano in
 *    coda e vengono ripresi automaticamente (StorageCleanupService).
 * Esito: mai un record senza file, e nessun file orfano definitivo.
 */
@Injectable()
export class AssetDeletionService {
  private readonly logger = new Logger(AssetDeletionService.name);

  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    private readonly dataSource: DataSource,
    private readonly cleanup: StorageCleanupService,
    private readonly ai: AiService,
  ) {}

  async delete(ownerId: string, id: string): Promise<void> {
    // un PROCESSING più vecchio della durata massima di un'analisi è interrotto
    const staleBefore = new Date(Date.now() - this.ai.staleAfterMs);

    const keys = await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .delete()
        .from(Asset)
        .where('id = :id AND owner_id = :ownerId', { id, ownerId })
        .andWhere(
          new Brackets((b) =>
            b
              .where('ai_status <> :processing', {
                processing: AiStatus.PROCESSING,
              })
              .orWhere('ai_started_at IS NULL')
              .orWhere('ai_started_at < :staleBefore', { staleBefore }),
          ),
        )
        // nomi di proprietà: TypeORM ignora in silenzio i nomi di colonna qui
        .returning(['originalKey', 'thumbnailKey', 'previewKey'])
        .execute();
      const row = (
        result.raw as Array<{
          original_key: string;
          thumbnail_key: string;
          preview_key: string;
        }>
      )[0];
      if (!row) return null;
      const objectKeys = [row.original_key, row.thumbnail_key, row.preview_key];
      await this.cleanup.enqueue(manager, objectKeys);
      return objectKeys;
    });

    if (!keys) {
      // nessuna riga eliminata: asset altrui o inesistente, oppure analisi in corso
      const exists = await this.assets.exists({ where: { id, ownerId } });
      throw exists ? AnalysisErrors.inProgress() : AssetErrors.notFound();
    }

    const remaining = await this.cleanup
      .processKeys(keys)
      .catch((error: Error) => {
        this.logger.error('Rimozione degli oggetti rinviata', error.message);
        return keys.length;
      });
    if (remaining) {
      this.logger.warn(
        `Asset ${id} eliminato; ${remaining} oggetti di storage in coda di rimozione`,
      );
    }
  }
}
