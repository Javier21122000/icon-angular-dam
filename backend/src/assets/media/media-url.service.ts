import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EnvironmentVariables } from '../../config/env.validation.js';

export type MediaVariant = 'thumbnail' | 'preview';
export const MEDIA_VARIANTS: readonly MediaVariant[] = ['thumbnail', 'preview'];

/**
 * URL firmati (HMAC-SHA256) per thumbnail e preview: utilizzabili direttamente
 * in <img>, che non può inviare l'header Authorization. Sono emessi solo al
 * proprietario dell'asset, insieme alle risposte autenticate.
 *
 * La scadenza è arrotondata a multipli del TTL: lo stesso URL resta stabile
 * per un po' e il browser può riusare la cache. Validità effettiva tra TTL e 2×TTL.
 */
@Injectable()
export class MediaUrlService {
  private readonly secret: string;
  private readonly ttl: number;
  private readonly baseUrl: string;
  /** Orologio sostituibile nei test. */
  now: () => number = () => Date.now();

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.secret = config.get('MEDIA_URL_SECRET', { infer: true });
    this.ttl = config.get('MEDIA_URL_TTL_SECONDS', { infer: true });
    this.baseUrl = config
      .get('PUBLIC_API_URL', { infer: true })
      .replace(/\/+$/, '');
  }

  sign(assetId: string, variant: MediaVariant): string {
    const nowSec = Math.floor(this.now() / 1000);
    const exp = (Math.floor(nowSec / this.ttl) + 2) * this.ttl;
    const sig = this.signature(assetId, variant, exp);
    return `${this.baseUrl}/api/assets/${assetId}/${variant}?exp=${exp}&sig=${sig}`;
  }

  /** @returns secondi residui di validità, oppure null se l'URL non è valido o è scaduto. */
  verify(
    assetId: string,
    variant: MediaVariant,
    exp: unknown,
    sig: unknown,
  ): number | null {
    if (
      typeof exp !== 'string' ||
      typeof sig !== 'string' ||
      !/^\d{1,12}$/.test(exp)
    ) {
      return null;
    }
    const expSec = Number(exp);
    const remaining = expSec - Math.floor(this.now() / 1000);
    if (remaining <= 0) return null;
    const expected = Buffer.from(this.signature(assetId, variant, expSec));
    const given = Buffer.from(sig);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return null;
    }
    return remaining;
  }

  private signature(
    assetId: string,
    variant: MediaVariant,
    exp: number,
  ): string {
    return createHmac('sha256', this.secret)
      .update(`${assetId}.${variant}.${exp}`)
      .digest('base64url');
  }
}
