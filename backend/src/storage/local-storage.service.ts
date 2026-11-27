import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  assertValidKey,
  StorageObjectNotFoundError,
  StorageService,
  type StoredObject,
} from './storage.service.js';

/**
 * Storage su filesystem locale. La directory è fuori dalle risorse statiche:
 * i file sono accessibili solo tramite StorageService.
 */
export class LocalStorageService extends StorageService {
  private readonly root: string;

  constructor(rootDir: string) {
    super();
    this.root = path.resolve(rootDir);
  }

  /** Il content type serve ai provider remoti; sul filesystem lo determina l'estensione. */
  async put(key: string, data: Buffer, _contentType?: string): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    // scrittura atomica: file temporaneo + rename, mai file parziali sulla chiave finale
    const tmp = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, data, { flag: 'wx' });
      await rename(tmp, target);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }

  async open(key: string): Promise<StoredObject> {
    const target = this.resolve(key);
    try {
      const info = await stat(target);
      if (!info.isFile()) throw new StorageObjectNotFoundError(key);
      return { stream: createReadStream(target), size: info.size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new StorageObjectNotFoundError(key);
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  private resolve(key: string): string {
    assertValidKey(key);
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) {
      throw new Error(`Chiave di storage fuori dalla directory: ${key}`);
    }
    return target;
  }
}
