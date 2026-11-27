import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service.js';
import { AssetErrors } from './asset-errors.js';
import {
  type AssetDetailDto,
  type AssetListResponseDto,
  toAssetDetail,
  toAssetSummary,
} from './dto/asset-response.dto.js';
import type { ListAssetsQueryDto } from './dto/list-assets.query.dto.js';
import type { AssetStatus } from './entities/asset-status.enum.js';
import { Asset } from './entities/asset.entity.js';
import { extractExif } from './image/exif.js';
import { detectFormat } from './image/file-signature.js';
import { ImageProcessorService } from './image/image-processor.service.js';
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
        originalName: sanitizeOriginalName(file.originalname),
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
    const qb = this.assets
      .createQueryBuilder('a')
      .where('a.ownerId = :ownerId', { ownerId });
    if (query.status)
      qb.andWhere('a.status = :status', { status: query.status });
    if (query.tag) qb.andWhere(':tag = ANY(a.tags)', { tag: query.tag });
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      qb.andWhere(`a.originalName ILIKE :q ESCAPE '\\'`, { q: pattern });
    }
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

  async findOne(ownerId: string, id: string): Promise<AssetDetailDto> {
    return toAssetDetail(await this.getOwned(ownerId, id), this.urls);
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

  /** Chiave di storage di una variante (per gli URL firmati, già verificati). */
  async variantKey(id: string, variant: MediaVariant): Promise<string> {
    const asset = await this.assets.findOne({
      where: { id },
      select: { id: true, thumbnailKey: true, previewKey: true },
    });
    if (!asset) throw AssetErrors.notFound();
    return variant === 'thumbnail' ? asset.thumbnailKey : asset.previewKey;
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
