import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  assertValidKey,
  StorageObjectNotFoundError,
  StorageService,
  type StoredObject,
} from './storage.service.js';

export interface SupabaseStorageOptions {
  /** URL del progetto, es. https://xyzcompany.supabase.co */
  url: string;
  /** Chiave service_role: solo lato server, bypassa le policy RLS. */
  serviceRoleKey: string;
  bucket: string;
  /** Timeout fino alla ricezione degli header di risposta. */
  timeoutMs: number;
}

export class StorageConfigurationError extends Error {}

/**
 * Storage su bucket PRIVATO Supabase, tramite l'API REST di Storage
 * (`/storage/v1`), con la chiave service_role. Le immagini restano servite
 * dall'API (URL firmati HMAC, controllo del proprietario): il bucket non è
 * mai esposto al browser.
 *
 * All'avvio verifica che il bucket esista e NON sia pubblico, altrimenti
 * l'applicazione non parte.
 */
export class SupabaseStorageService
  extends StorageService
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(SupabaseStorageService.name);
  private readonly base: string;

  /** Sostituibile nei test unitari. */
  fetchImpl: typeof fetch = (input, init) => fetch(input, init);

  constructor(private readonly options: SupabaseStorageOptions) {
    super();
    this.base = `${options.url.replace(/\/+$/, '')}/storage/v1`;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.verifyBucket();
  }

  /** Bucket esistente e privato; un errore di rete non blocca l'avvio. */
  async verifyBucket(): Promise<void> {
    let res: Response;
    try {
      res = await this.request(
        `bucket/${encodeURIComponent(this.options.bucket)}`,
        {
          method: 'GET',
        },
      );
    } catch (error) {
      this.logger.warn(
        `Verifica del bucket non eseguita (rete): ${(error as Error).message}`,
      );
      return;
    }
    if (res.status === 401 || res.status === 403) {
      throw new StorageConfigurationError(
        'Supabase Storage: chiave non valida (SUPABASE_SERVICE_ROLE_KEY)',
      );
    }
    if (!res.ok) {
      throw new StorageConfigurationError(
        `Supabase Storage: bucket "${this.options.bucket}" non trovato o non accessibile (HTTP ${res.status})`,
      );
    }
    const info = (await res.json()) as { public?: boolean };
    if (info.public !== false) {
      throw new StorageConfigurationError(
        `Supabase Storage: il bucket "${this.options.bucket}" è pubblico. ICON richiede un bucket privato.`,
      );
    }
    this.logger.log(`Bucket privato "${this.options.bucket}" verificato`);
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const res = await this.request(this.objectPath(key), {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        // mai sovrascrivere: le chiavi sono uniche per asset
        'x-upsert': 'false',
        'Cache-Control': 'max-age=3600',
      },
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      throw new Error(
        `Upload su Supabase fallito (HTTP ${res.status}): ${await errorText(res)}`,
      );
    }
    await res.body?.cancel();
  }

  async open(key: string): Promise<StoredObject> {
    const res = await this.request(this.objectPath(key), { method: 'GET' });
    if (!res.ok) {
      const text = await errorText(res);
      if (isNotFound(res.status, text))
        throw new StorageObjectNotFoundError(key);
      throw new Error(
        `Lettura da Supabase fallita (HTTP ${res.status}): ${text}`,
      );
    }
    if (!res.body) throw new StorageObjectNotFoundError(key);
    const length = Number(res.headers.get('content-length'));
    return {
      stream: Readable.fromWeb(res.body as unknown as WebReadableStream),
      size: Number.isFinite(length) && length > 0 ? length : undefined,
    };
  }

  /** Idempotente: un oggetto già assente non è un errore. */
  async delete(key: string): Promise<void> {
    assertValidKey(key);
    const res = await this.request(
      `object/${encodeURIComponent(this.options.bucket)}`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [key] }),
      },
    );
    const text = await errorText(res);
    if (!res.ok && !isNotFound(res.status, text)) {
      throw new Error(
        `Eliminazione da Supabase fallita (HTTP ${res.status}): ${text}`,
      );
    }
  }

  private objectPath(key: string): string {
    assertValidKey(key);
    const encoded = key.split('/').map(encodeURIComponent).join('/');
    return `object/${encodeURIComponent(this.options.bucket)}/${encoded}`;
  }

  /** Il timeout copre solo l'attesa degli header: lo stream del corpo non viene interrotto. */
  private async request(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      return await this.fetchImpl(`${this.base}/${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.options.serviceRoleKey}`,
          apikey: this.options.serviceRoleKey,
          ...(init.headers as Record<string, string> | undefined),
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Corpo d'errore ridotto per i log (mai la chiave, che è solo negli header). */
async function errorText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 200);
  } catch {
    return '';
  }
}

/** Supabase può segnalare l'assenza con 404 oppure con 400 e statusCode "404" nel corpo. */
function isNotFound(status: number, text: string): boolean {
  return (
    status === 404 ||
    (status === 400 &&
      /"statusCode"\s*:\s*"?404|not_found|not found/i.test(text))
  );
}
