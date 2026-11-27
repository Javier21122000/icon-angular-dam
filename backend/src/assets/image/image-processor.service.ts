import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp, { type Metadata } from 'sharp';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { AssetErrors } from '../asset-errors.js';
import type { SupportedFormat } from './file-signature.js';

export const THUMBNAIL_MAX_SIDE = 400;
export const PREVIEW_MAX_SIDE = 1600;

export interface ProcessedImage {
  /** Dimensioni come visualizzate (orientamento EXIF applicato). */
  width: number;
  height: number;
  thumbnail: Buffer;
  preview: Buffer;
}

/**
 * Decodifica completa e generazione delle varianti WebP. L'originale non viene
 * mai modificato: le varianti sono buffer nuovi, in sRGB, ruotate secondo
 * l'EXIF, senza ingrandimenti e senza metadati (Sharp li rimuove per default).
 */
@Injectable()
export class ImageProcessorService {
  private readonly maxPixels: number;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.maxPixels = config.get('MAX_IMAGE_PIXELS', { infer: true });
  }

  async process(
    buffer: Buffer,
    expected: SupportedFormat,
  ): Promise<ProcessedImage> {
    let meta: Metadata;
    try {
      meta = await this.input(buffer).metadata();
    } catch (error) {
      throw this.mapError(error);
    }
    if (meta.format !== expected || !meta.width || !meta.height) {
      throw AssetErrors.invalidImage();
    }
    // controllo sull'header, prima di decodificare l'immagine
    if (meta.width * meta.height > this.maxPixels) {
      throw AssetErrors.imageTooLarge(this.maxPixels);
    }

    const rotated = (meta.orientation ?? 1) >= 5;
    try {
      // la generazione decodifica l'intera immagine: rileva file troncati o corrotti
      const [thumbnail, preview] = await Promise.all([
        this.variant(buffer, THUMBNAIL_MAX_SIDE, 75),
        this.variant(buffer, PREVIEW_MAX_SIDE, 82),
      ]);
      return {
        width: rotated ? meta.height : meta.width,
        height: rotated ? meta.width : meta.height,
        thumbnail,
        preview,
      };
    } catch (error) {
      throw this.mapError(error);
    }
  }

  private input(buffer: Buffer) {
    // 'truncated': rifiuta i file troncati, tollera i warning minori dei JPEG reali
    return sharp(buffer, {
      failOn: 'truncated',
      limitInputPixels: this.maxPixels,
    });
  }

  private variant(
    buffer: Buffer,
    maxSide: number,
    quality: number,
  ): Promise<Buffer> {
    return this.input(buffer)
      .rotate()
      .resize({
        width: maxSide,
        height: maxSide,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toColourspace('srgb')
      .webp({ quality })
      .toBuffer();
  }

  private mapError(error: unknown) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) {
      return AssetErrors.imageTooLarge(this.maxPixels);
    }
    return AssetErrors.invalidImage();
  }
}
