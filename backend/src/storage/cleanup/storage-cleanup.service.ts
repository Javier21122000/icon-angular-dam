import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, In, Repository } from 'typeorm';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { StorageService } from '../storage.service.js';
import { StorageDeletion } from './storage-deletion.entity.js';

/** Attesa massima tra due tentativi sullo stesso oggetto. */
const MAX_BACKOFF_MS = 60 * 60 * 1000;

/**
 * Rimozione affidabile degli oggetti di storage (outbox):
 * 1. chi elimina un asset accoda le chiavi con `enqueue`, nella STESSA
 *    transazione che elimina il record;
 * 2. dopo il commit gli oggetti vengono rimossi (`process`); in caso di errore
 *    la riga resta e viene ripresa con attesa crescente (1, 2, 4… min, max 1 h),
 *    all'avvio e a intervalli regolari.
 * Le chiamate allo storage avvengono fuori da qualsiasi transazione; la
 * rimozione è idempotente, quindi un doppio tentativo non è un problema.
 */
@Injectable()
export class StorageCleanupService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(StorageCleanupService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectRepository(StorageDeletion)
    private readonly deletions: Repository<StorageDeletion>,
    private readonly storage: StorageService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  onApplicationBootstrap(): void {
    const seconds = this.config.get('STORAGE_CLEANUP_INTERVAL_SECONDS', {
      infer: true,
    });
    if (seconds <= 0) return;
    this.timer = setInterval(() => void this.processDue(), seconds * 1000);
    this.timer.unref();
    // riprende subito eventuali rimozioni rimaste in sospeso (es. dopo un riavvio)
    void this.processDue();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Accoda le chiavi da rimuovere: va chiamato dentro la transazione dell'eliminazione. */
  async enqueue(manager: EntityManager, keys: string[]): Promise<void> {
    if (keys.length) {
      await manager.insert(
        StorageDeletion,
        keys.map((objectKey) => ({ objectKey })),
      );
    }
  }

  /** Rimuove subito le chiavi indicate (dopo il commit). @returns quante restano in coda. */
  async processKeys(keys: string[]): Promise<number> {
    const rows = await this.deletions.find({ where: { objectKey: In(keys) } });
    return this.process(rows);
  }

  /** Rimuove gli oggetti con tentativo scaduto. @returns quanti restano in errore. */
  async processDue(limit = 100): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      // stesso orologio (del database) usato per scrivere next_attempt_at
      const rows = await this.deletions
        .createQueryBuilder('d')
        .where('d.next_attempt_at <= now()')
        .orderBy('d.id', 'ASC')
        .limit(limit)
        .getMany();
      return await this.process(rows);
    } catch (error) {
      this.logger.error(
        'Pulizia dello storage non eseguita',
        (error as Error).message,
      );
      return 0;
    } finally {
      this.running = false;
    }
  }

  /** Righe ancora in coda (diagnostica e test). */
  pendingCount(): Promise<number> {
    return this.deletions.count();
  }

  private async process(rows: StorageDeletion[]): Promise<number> {
    let failed = 0;
    for (const row of rows) {
      try {
        await this.storage.delete(row.objectKey);
        await this.deletions.delete({ id: row.id });
      } catch (error) {
        failed++;
        const attempts = row.attempts + 1;
        const wait = Math.min(60_000 * 2 ** (attempts - 1), MAX_BACKOFF_MS);
        await this.deletions.update(
          { id: row.id },
          {
            attempts,
            lastError: (error as Error).message.slice(0, 200),
            nextAttemptAt: () =>
              `now() + interval '${Math.round(wait / 1000)} seconds'`,
          },
        );
        this.logger.warn(
          `Rimozione di ${row.objectKey} fallita (tentativo ${attempts}), nuovo tentativo tra ${Math.round(wait / 60_000)} min`,
        );
      }
    }
    return failed;
  }
}
