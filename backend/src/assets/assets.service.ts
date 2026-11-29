import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Brackets, Repository, type SelectQueryBuilder } from 'typeorm';
import { StorageService } from '../storage/storage.service.js';
import { AssetErrors } from './asset-errors.js';
import {
  type AssetDetailDto,
  type AssetListResponseDto,
  toAssetDetail,
  toAssetSummary,
} from './dto/asset-response.dto.js';
import type {
  AssetFiltersDto,
  ListAssetsQueryDto,
} from './dto/list-assets.query.dto.js';
import { toCsv } from './export/csv.js';
import { AssetStatus } from './entities/asset-status.enum.js';
import { Asset } from './entities/asset.entity.js';
import { extractExif } from './image/exif.js';
import { detectFormat } from './image/file-signature.js';
import { ImageProcessorService } from './image/image-processor.service.js';
import { normalizeDisplayName } from './display-name.util.js';
import { sanitizeOriginalName } from './file-name.util.js';
import {
  MediaUrlService,
  type MediaVariant,
} from './media/media-url.service.js';

/** File ricevuto da Multer (memoryStorage). */
export interface UploadedImageFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** Pattern ILIKE "contiene": % e _ dell'utente sono letterali, non jolly. */
function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Opzioni di export: filtri della galleria, più selezione per ID e ultime N. */
export interface ExportOptions extends AssetFiltersDto {
  /** Solo questi asset (sempre del proprietario: gli altri sono ignorati). */
  ids?: string[];
  /** Solo le ultime N caricate (dopo i filtri). */
  latest?: number;
}

/** Etichette italiane degli stati (PROGETTAZIONE.md, "Stati"). */
const STATUS_LABELS: Record<AssetStatus, string> = {
  [AssetStatus.PENDING_REVIEW]: 'Da rivedere',
  [AssetStatus.APPROVED]: 'Approvata',
  [AssetStatus.REJECTED]: 'Scartata',
};

@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);

  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    private readonly storage: StorageService,
    private readonly images: ImageProcessorService,
    private readonly urls: MediaUrlService,
  ) {}

  /**
   * Valida, archivia e registra una fotografia. In caso di errore non resta
   * nulla: nessun record nel DB e nessun file nello storage (compensazione).
   */
  async upload(
    ownerId: string,
    file: UploadedImageFile | undefined,
  ): Promise<AssetDetailDto> {
    if (!file?.buffer?.length) throw AssetErrors.noFile();

    const detected = detectFormat(file.buffer);
    if (!detected.supported) {
      throw detected.kind === 'raw'
        ? AssetErrors.rawNotSupported()
        : AssetErrors.unsupportedFormat();
    }

    const image = await this.images.process(file.buffer, detected.format);
    const exif = await extractExif(file.buffer);

    const id = randomUUID();
    const originalName = sanitizeOriginalName(file.originalname);
    const prefix = `assets/${ownerId}/${id}`;
    const keys = {
      originalKey: `${prefix}/original.${detected.format === 'jpeg' ? 'jpg' : 'png'}`,
      thumbnailKey: `${prefix}/thumbnail.webp`,
      previewKey: `${prefix}/preview.webp`,
    };

    const written: string[] = [];
    try {
      // l'originale viene salvato byte per byte, senza modifiche
      await this.storage.put(keys.originalKey, file.buffer, detected.mimeType);
      written.push(keys.originalKey);
      await this.storage.put(keys.thumbnailKey, image.thumbnail, 'image/webp');
      written.push(keys.thumbnailKey);
      await this.storage.put(keys.previewKey, image.preview, 'image/webp');
      written.push(keys.previewKey);
    } catch (error) {
      this.logger.error('Scrittura storage fallita', (error as Error).message);
      await this.cleanup(written);
      throw AssetErrors.storageUnavailable();
    }

    try {
      await this.assets.insert({
        id,
        ownerId,
        originalName,
        displayName: originalName,
        mimeType: detected.mimeType,
        sizeBytes: file.buffer.length,
        width: image.width,
        height: image.height,
        ...exif,
        ...keys,
      });
    } catch (error) {
      await this.cleanup(written);
      throw error;
    }

    return toAssetDetail(await this.getOwned(ownerId, id), this.urls);
  }

  async list(
    ownerId: string,
    query: ListAssetsQueryDto,
  ): Promise<AssetListResponseDto> {
    const qb = this.filtered(ownerId, query);
    const [rows, total] = await qb
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getManyAndCount();

    return {
      items: rows.map((a) => toAssetSummary(a, this.urls)),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  /**
   * CSV degli asset dell'utente (stessa logica di ricerca e ordinamento della
   * galleria, senza paginazione): nome file, tag, descrizione e stato.
   * Senza opzioni esporta l'intero archivio.
   */
  async exportCsv(
    ownerId: string,
    options: ExportOptions,
  ): Promise<{ csv: string; count: number }> {
    const qb = this.filtered(ownerId, options)
      .select([
        'a.id',
        'a.originalName',
        'a.displayName',
        'a.tags',
        'a.description',
        'a.status',
        'a.createdAt',
      ])
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC');
    if (options.ids?.length)
      qb.andWhere('a.id IN (:...ids)', { ids: options.ids });
    if (options.latest) qb.limit(options.latest);
    const rows = await qb.getMany();
    return {
      count: rows.length,
      csv: toCsv(
        ['Nome file', 'Tag', 'Descrizione', 'Stato', 'Nome originale'],
        rows.map((a) => [
          a.displayName,
          a.tags.join(', '),
          a.description,
          STATUS_LABELS[a.status],
          a.originalName,
        ]),
      ),
    };
  }

  async findOne(ownerId: string, id: string): Promise<AssetDetailDto> {
    return toAssetDetail(await this.getOwned(ownerId, id), this.urls);
  }

  /**
   * Rinomina: cambia solo il nome visualizzato. Nome originale, chiavi di
   * storage, file, EXIF, stato e dati AI restano invariati.
   */
  async rename(
    ownerId: string,
    id: string,
    name: string,
  ): Promise<AssetDetailDto> {
    const asset = await this.assets.findOne({
      where: { id, ownerId },
      select: { id: true, mimeType: true, originalName: true },
    });
    if (!asset) throw AssetErrors.notFound();
    const result = normalizeDisplayName(
      name,
      asset.mimeType,
      asset.originalName,
    );
    if (!result.ok) throw AssetErrors.invalidName(result.error);
    const updated = await this.assets.update(
      { id, ownerId },
      { displayName: result.name },
    );
    if (!updated.affected) throw AssetErrors.notFound();
    return this.findOne(ownerId, id);
  }

  /** Decisione reversibile; aggiornamento filtrato per proprietario in un'unica query. */
  async updateStatus(
    ownerId: string,
    id: string,
    status: AssetStatus,
  ): Promise<AssetDetailDto> {
    const result = await this.assets.update({ id, ownerId }, { status });
    if (!result.affected) throw AssetErrors.notFound();
    return this.findOne(ownerId, id);
  }

  /** Dati per servire l'originale, solo se l'asset appartiene all'utente. */
  async originalFile(
    ownerId: string,
    id: string,
  ): Promise<
    Pick<Asset, 'originalKey' | 'mimeType' | 'sizeBytes' | 'displayName'>
  > {
    const asset = await this.assets.findOne({
      where: { id, ownerId },
      select: {
        id: true,
        originalKey: true,
        mimeType: true,
        sizeBytes: true,
        displayName: true,
      },
    });
    if (!asset) throw AssetErrors.notFound();
    return asset;
  }

  /** Chiave di storage di una variante (per gli URL firmati, già verificati). */
  async variantKey(id: string, variant: MediaVariant): Promise<string> {
    const asset = await this.assets.findOne({
      where: { id },
      select: { id: true, thumbnailKey: true, previewKey: true },
    });
    if (!asset) throw AssetErrors.notFound();
    return variant === 'thumbnail' ? asset.thumbnailKey : asset.previewKey;
  }

  /** Query per proprietario con i filtri della galleria (AND). */
  private filtered(
    ownerId: string,
    f: AssetFiltersDto,
  ): SelectQueryBuilder<Asset> {
    const qb = this.assets
      .createQueryBuilder('a')
      .where('a.ownerId = :ownerId', { ownerId });
    if (f.status) qb.andWhere('a.status = :status', { status: f.status });
    // tag: corrispondenza parziale su ciascun tag ("tazz" trova "tazzina")
    if (f.tag) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM unnest(a.tags) AS ft(tag) WHERE ft.tag ILIKE :tagPattern ESCAPE '\\')`,
        { tagPattern: containsPattern(f.tag) },
      );
    }
    // ricerca generale: nome file, tag o descrizione
    if (f.q) {
      qb.andWhere(
        new Brackets((b) =>
          b
            .where(`a.displayName ILIKE :q ESCAPE '\\'`)
            .orWhere(`a.originalName ILIKE :q ESCAPE '\\'`)
            .orWhere(`a.description ILIKE :q ESCAPE '\\'`)
            .orWhere(
              `EXISTS (SELECT 1 FROM unnest(a.tags) AS qt(tag) WHERE qt.tag ILIKE :q ESCAPE '\\')`,
            ),
        ),
        { q: containsPattern(f.q) },
      );
    }
    return qb;
  }

  /** Il filtro per proprietario è nella query: l'asset di un altro utente "non esiste". */
  private async getOwned(ownerId: string, id: string): Promise<Asset> {
    const asset = await this.assets.findOne({ where: { id, ownerId } });
    if (!asset) throw AssetErrors.notFound();
    return asset;
  }

  private async cleanup(keys: string[]): Promise<void> {
    await Promise.all(
      keys.map((key) =>
        this.storage
          .delete(key)
          .catch((error: Error) =>
            this.logger.error(`Pulizia fallita per ${key}`, error.message),
          ),
      ),
    );
  }
}
