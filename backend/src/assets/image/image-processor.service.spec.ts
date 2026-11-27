import type { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import sharp from 'sharp';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import {
  jpegWithExif,
  plainPng,
  truncatedJpeg,
} from '../../../test/support/images.js';
import { ImageProcessorService } from './image-processor.service.js';

const make = (maxPixels = 50_000_000) =>
  new ImageProcessorService({
    get: () => maxPixels,
  } as unknown as ConfigService<EnvironmentVariables, true>);

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return ((e as HttpException).getResponse() as { code: string }).code;
  }
  return 'NESSUN_ERRORE';
};

describe('ImageProcessorService', () => {
  it('genera thumbnail (≤400) e preview (≤1600) WebP più leggere, senza EXIF', async () => {
    const original = await jpegWithExif(3000, 2000);
    const res = await make().process(original, 'jpeg');
    const thumb = await sharp(res.thumbnail).metadata();
    const prev = await sharp(res.preview).metadata();

    expect(res).toMatchObject({ width: 3000, height: 2000 });
    expect([thumb.format, thumb.width, thumb.height]).toEqual([
      'webp',
      400,
      267,
    ]);
    expect([prev.format, prev.width, prev.height]).toEqual([
      'webp',
      1600,
      1067,
    ]);
    expect(res.thumbnail.length).toBeLessThan(res.preview.length);
    expect(res.preview.length).toBeLessThan(original.length);
    expect(thumb.exif).toBeUndefined();
  });

  it("applica l'orientamento EXIF a dimensioni e varianti", async () => {
    const res = await make().process(await jpegWithExif(1200, 800, 6), 'jpeg');
    expect(res).toMatchObject({ width: 800, height: 1200 });
    const thumb = await sharp(res.thumbnail).metadata();
    expect([thumb.width, thumb.height]).toEqual([267, 400]);
  });

  it('non ingrandisce le immagini piccole', async () => {
    const res = await make().process(await plainPng(300, 200), 'png');
    const prev = await sharp(res.preview).metadata();
    expect([prev.width, prev.height]).toEqual([300, 200]);
  });

  it('422 INVALID_IMAGE per file troncati o con formato diverso da quello rilevato', async () => {
    expect(await codeOf(make().process(await truncatedJpeg(), 'jpeg'))).toBe(
      'INVALID_IMAGE',
    );
    expect(await codeOf(make().process(await plainPng(), 'jpeg'))).toBe(
      'INVALID_IMAGE',
    );
  });

  it('413 IMAGE_TOO_LARGE oltre il limite di pixel', async () => {
    expect(
      await codeOf(make(10_000).process(await plainPng(200, 100), 'png')),
    ).toBe('IMAGE_TOO_LARGE');
  });
});
