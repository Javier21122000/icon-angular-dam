import type { Readable } from 'node:stream';

export interface StoredObject {
  stream: Readable;
  /** Byte, se noti (Content-Length): un provider remoto può non indicarli. */
  size?: number;
}

/**
 * Astrazione dello storage degli oggetti (originali, thumbnail, preview).
 * Le chiavi sono generate solo dal backend; il resto dell'app non conosce
 * percorsi né provider. In locale: filesystem; online: bucket privato.
 */
export abstract class StorageService {
  abstract put(key: string, data: Buffer, contentType: string): Promise<void>;
  /** Lancia StorageObjectNotFoundError se l'oggetto non esiste. */
  abstract open(key: string): Promise<StoredObject>;
  /** Idempotente: non fallisce se l'oggetto non esiste. */
  abstract delete(key: string): Promise<void>;
}

export class StorageObjectNotFoundError extends Error {
  constructor(key: string) {
    super(`Oggetto di storage non trovato: ${key}`);
  }
}

/** Chiavi ammesse: segmenti alfanumerici con - _ . separati da "/", senza "..". */
const KEY_PATTERN = /^[a-z0-9_-]+(?:\/[a-z0-9_.-]+)*$/i;

export function assertValidKey(key: string): void {
  if (
    !KEY_PATTERN.test(key) ||
    key.split('/').some((s) => s === '..' || s === '.')
  ) {
    throw new Error(`Chiave di storage non valida: ${key}`);
  }
}
