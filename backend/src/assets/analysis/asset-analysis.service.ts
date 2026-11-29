import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { buffer } from 'node:stream/consumers';
import { Brackets, Repository } from 'typeorm';
import { toAiImage } from '../../ai/ai-image.js';
import { AiError } from '../../ai/ai.errors.js';
import { AiService } from '../../ai/ai.service.js';
import { StorageService } from '../../storage/storage.service.js';
import { AssetErrors } from '../asset-errors.js';
import { AiStatus } from '../entities/asset-status.enum.js';
import { Asset } from '../entities/asset.entity.js';
import { AnalysisErrors } from './analysis-errors.js';

/**
 * Esegue l'analisi AI di un asset e ne persiste lo stato:
 * PENDING/FAILED/(COMPLETED con force) → PROCESSING → COMPLETED | FAILED.
 *
 * - L'avvio è un unico UPDATE condizionato: due richieste per lo stesso asset
 *   non possono partire insieme. Un PROCESSING più vecchio di staleAfterMs
 *   (es. dopo un riavvio) viene considerato interrotto e può ripartire.
 * - L'esito viene scritto solo se l'analisi è ancora quella avviata.
 * - Lo stato di revisione (status) non viene mai toccato. In caso di errore
 *   i dati AI precedenti restano invariati; la foto non viene mai rimossa.
 */
@Injectable()
export class AssetAnalysisService {
  private readonly logger = new Logger(AssetAnalysisService.name);

  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    private readonly storage: StorageService,
    private readonly ai: AiService,
  ) {}

  async analyze(ownerId: string, id: string, force: boolean): Promise<void> {
    if (!this.ai.enabled) throw AnalysisErrors.unavailable();
    // prima l'esistenza (404 per asset altrui), poi la disponibilità dei provider
    if (!(await this.assets.exists({ where: { id, ownerId } })))
      throw AssetErrors.notFound();
    // nessun provider disponibile ora: si sospende senza toccare l'asset
    const suspension = this.ai.suspension();
    if (suspension) {
      this.logger.warn(`Analisi sospesa: ${suspension.reasons.join('; ')}`);
      throw AnalysisErrors.suspended(suspension.retryAfterMs);
    }

    const startedAt = new Date();
    const previewKey = await this.claim(ownerId, id, startedAt, force);

    let result;
    try {
      const image = await this.prepareImage(previewKey);
      result = await this.ai.analyzeImage(image);
    } catch (error) {
      const code = error instanceof AiError ? error.code : 'AI_INTERNAL_ERROR';
      const retryAfterMs =
        error instanceof AiError ? error.retryAfterMs : undefined;
      if (!(error instanceof AiError)) {
        this.logger.error(
          "Errore inatteso durante l'analisi",
          (error as Error).stack,
        );
      }
      await this.assets.update(
        { id, aiStatus: AiStatus.PROCESSING, aiStartedAt: startedAt },
        { aiStatus: AiStatus.FAILED, aiErrorCode: code, aiStartedAt: null },
      );
      throw AnalysisErrors.fromCode(code, retryAfterMs);
    }

    const { analysis, model, provider } = result;
    const saved = await this.assets.update(
      { id, aiStatus: AiStatus.PROCESSING, aiStartedAt: startedAt },
      {
        // campi espliciti: shotType non ha colonna, è già incluso nei tag
        color: analysis.color,
        productType: analysis.productType,
        background: analysis.background,
        tags: analysis.tags,
        description: analysis.description,
        aiStatus: AiStatus.COMPLETED,
        aiErrorCode: null,
        aiStartedAt: null,
        aiAnalyzedAt: () => 'now()',
        aiModel: model,
        aiProvider: provider,
      },
    );
    // l'analisi non è più quella avviata (asset eliminato o analisi ripartita)
    if (!saved.affected) {
      const exists = await this.assets.exists({ where: { id, ownerId } });
      throw exists ? AnalysisErrors.inProgress() : AssetErrors.notFound();
    }
  }

  /** @returns la chiave della preview dell'asset preso in carico. */
  private async claim(
    ownerId: string,
    id: string,
    startedAt: Date,
    force: boolean,
  ): Promise<string> {
    const staleBefore = new Date(startedAt.getTime() - this.ai.staleAfterMs);
    const qb = this.assets
      .createQueryBuilder()
      .update(Asset)
      .set({
        aiStatus: AiStatus.PROCESSING,
        aiErrorCode: null,
        aiStartedAt: startedAt,
      })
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
      );
    if (!force)
      qb.andWhere('ai_status <> :completed', { completed: AiStatus.COMPLETED });

    // nomi di proprietà: TypeORM ignora in silenzio i nomi di colonna in questo array
    const result = await qb.returning(['previewKey']).execute();
    const row = (result.raw as Array<{ preview_key: string }>)[0];
    if (row) return row.preview_key;

    // nessuna riga aggiornata: si determina il motivo
    const asset = await this.assets.findOne({
      where: { id, ownerId },
      select: { id: true, aiStatus: true },
    });
    if (!asset) throw AssetErrors.notFound();
    if (asset.aiStatus === AiStatus.PROCESSING)
      throw AnalysisErrors.inProgress();
    throw AnalysisErrors.alreadyCompleted();
  }

  /** JPEG ridotto ricavato dalla preview: mai l'originale, nessun metadato. */
  private async prepareImage(previewKey: string): Promise<Buffer> {
    try {
      const object = await this.storage.open(previewKey);
      return await toAiImage(await buffer(object.stream));
    } catch (error) {
      this.logger.error(
        "Preview non disponibile per l'analisi",
        (error as Error).message,
      );
      throw new AiError('AI_IMAGE_UNAVAILABLE', 'Preview non leggibile');
    }
  }
}
