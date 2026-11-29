import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import {
  AnalyzeRateLimit,
  UploadRateLimit,
} from '../common/rate-limit/rate-limit.decorators.js';
import {
  StorageObjectNotFoundError,
  StorageService,
} from '../storage/storage.service.js';
import type { User } from '../users/entities/user.entity.js';
import { AssetErrors } from './asset-errors.js';
import { AssetIdPipe } from './asset-id.pipe.js';
import { AssetAnalysisService } from './analysis/asset-analysis.service.js';
import { AssetsService, type UploadedImageFile } from './assets.service.js';
import { AnalyzeAssetDto } from './dto/analyze-asset.dto.js';
import { AssetDeletionService } from './deletion/asset-deletion.service.js';
import { RenameAssetDto } from './dto/rename-asset.dto.js';
import type {
  AssetDetailDto,
  AssetListResponseDto,
} from './dto/asset-response.dto.js';
import {
  ExportAssetsBodyDto,
  ExportAssetsQueryDto,
  ListAssetsQueryDto,
} from './dto/list-assets.query.dto.js';
import { UpdateAssetStatusDto } from './dto/update-status.dto.js';

/** Tutte le rotte richiedono il JWT (guard globale) e operano solo sugli asset dell'utente. */
@Controller('assets')
export class AssetsController {
  constructor(
    private readonly assetsService: AssetsService,
    private readonly analysisService: AssetAnalysisService,
    private readonly deletionService: AssetDeletionService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Un file per richiesta, nel campo multipart `file`.
   * Rate limit per utente, verificato prima di ricevere il file.
   */
  @Post()
  @UploadRateLimit()
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @CurrentUser() user: User,
    @UploadedFile() file: UploadedImageFile | undefined,
  ): Promise<AssetDetailDto> {
    return this.assetsService.upload(user.id, file);
  }

  @Get()
  list(
    @CurrentUser() user: User,
    @Query() query: ListAssetsQueryDto,
  ): Promise<AssetListResponseDto> {
    return this.assetsService.list(user.id, query);
  }

  /**
   * Export CSV. Dichiarata prima di `:id`. Senza parametri esporta l'intero
   * archivio; con status/tag/q i risultati filtrati; con latest le ultime N.
   * Richiede il JWT: il frontend la scarica con HttpClient (blob).
   */
  @Get('export.csv')
  @Header('Cache-Control', 'no-store')
  async exportCsv(
    @CurrentUser() user: User,
    @Query() query: ExportAssetsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return this.csvFile(
      res,
      await this.assetsService.exportCsv(user.id, query),
    );
  }

  /**
   * Come la GET, con le opzioni nel body: necessaria per le selezioni per ID
   * (fino a 1000), che non entrerebbero in un URL. 200, non crea risorse.
   */
  @Post('export.csv')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async exportCsvPost(
    @CurrentUser() user: User,
    @Body() body: ExportAssetsBodyDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return this.csvFile(res, await this.assetsService.exportCsv(user.id, body));
  }

  private csvFile(
    res: Response,
    { csv, count }: { csv: string; count: number },
  ) {
    // righe esportate: con la selezione per ID gli asset non trovati sono omessi
    res.setHeader('X-Export-Count', String(count));
    const date = new Date().toISOString().slice(0, 10);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="icon-export-${date}.csv"`,
    });
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
  ): Promise<AssetDetailDto> {
    return this.assetsService.findOne(user.id, id);
  }

  /**
   * File originale, byte per byte, solo al proprietario (JWT). MIME type
   * registrato all'upload; nome di download = nome visualizzato.
   * Thumbnail e preview restano sugli URL firmati.
   */
  @Get(':id/original')
  async original(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const asset = await this.assetsService.originalFile(user.id, id);
    try {
      const object = await this.storage.open(asset.originalKey);
      res.set({
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return new StreamableFile(object.stream, {
        type: asset.mimeType,
        length: object.size ?? asset.sizeBytes,
        disposition: attachmentDisposition(asset.displayName),
      });
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError)
        throw AssetErrors.notFound();
      throw error;
    }
  }

  /**
   * Avvia o ripete l'analisi AI e attende l'esito (sincrona).
   * `{ "force": true }` è richiesto per ripetere un'analisi già completata.
   */
  @Post(':id/analyze')
  @HttpCode(HttpStatus.OK)
  @AnalyzeRateLimit()
  async analyze(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
    @Body() dto: AnalyzeAssetDto,
  ): Promise<AssetDetailDto> {
    await this.analysisService.analyze(user.id, id, dto.force === true);
    return this.assetsService.findOne(user.id, id);
  }

  /** Rinomina: cambia solo il nome visualizzato. */
  @Patch(':id/name')
  rename(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
    @Body() dto: RenameAssetDto,
  ): Promise<AssetDetailDto> {
    return this.assetsService.rename(user.id, id, dto.name);
  }

  /**
   * Eliminazione definitiva (record e file). Diversa da "Scartata".
   * 204 senza corpo; 409 se un'analisi AI è in corso.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
  ): Promise<void> {
    await this.deletionService.delete(user.id, id);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: User,
    @Param('id', AssetIdPipe) id: string,
    @Body() dto: UpdateAssetStatusDto,
  ): Promise<AssetDetailDto> {
    return this.assetsService.updateStatus(user.id, id, dto.status);
  }
}

/**
 * Content-Disposition con nome ASCII di ripiego e `filename*` UTF-8 (RFC 6266),
 * così accenti e caratteri non latini arrivano intatti senza rompere l'header.
 */
export function attachmentDisposition(name: string): string {
  const fallback = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
