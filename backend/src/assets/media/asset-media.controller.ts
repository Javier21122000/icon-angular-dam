import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../auth/decorators/public.decorator.js';
import {
  StorageObjectNotFoundError,
  StorageService,
} from '../../storage/storage.service.js';
import { AssetErrors } from '../asset-errors.js';
import { AssetIdPipe } from '../asset-id.pipe.js';
import { AssetsService } from '../assets.service.js';
import { MediaUrlService, type MediaVariant } from './media-url.service.js';

/**
 * Serve thumbnail e preview tramite URL firmati. Pubblico rispetto al JWT
 * (un <img> non invia header), ma protetto dalla firma HMAC con scadenza.
 */
@Controller('assets')
export class AssetMediaController {
  constructor(
    private readonly urls: MediaUrlService,
    private readonly assetsService: AssetsService,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get(':id/thumbnail')
  thumbnail(
    @Param('id', AssetIdPipe) id: string,
    @Query('exp') exp: unknown,
    @Query('sig') sig: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.serve(id, 'thumbnail', exp, sig, res);
  }

  @Public()
  @Get(':id/preview')
  preview(
    @Param('id', AssetIdPipe) id: string,
    @Query('exp') exp: unknown,
    @Query('sig') sig: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.serve(id, 'preview', exp, sig, res);
  }

  private async serve(
    id: string,
    variant: MediaVariant,
    exp: unknown,
    sig: unknown,
    res: Response,
  ): Promise<StreamableFile> {
    const remaining = this.urls.verify(id, variant, exp, sig);
    if (remaining === null) {
      throw new ForbiddenException({
        code: 'INVALID_MEDIA_URL',
        message: 'Link immagine non valido o scaduto. Ricarica la pagina.',
      });
    }
    const key = await this.assetsService.variantKey(id, variant);
    try {
      const object = await this.storage.open(key);
      res.set({
        'Cache-Control': `private, max-age=${remaining}`,
        'X-Content-Type-Options': 'nosniff',
      });
      return new StreamableFile(object.stream, {
        type: 'image/webp',
        ...(object.size !== undefined && { length: object.size }),
      });
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError)
        throw AssetErrors.notFound();
      throw error;
    }
  }
}
