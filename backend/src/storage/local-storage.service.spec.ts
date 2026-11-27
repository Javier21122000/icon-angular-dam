import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { LocalStorageService } from './local-storage.service.js';
import { StorageObjectNotFoundError } from './storage.service.js';

describe('LocalStorageService', () => {
  let dir: string;
  let storage: LocalStorageService;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'icon-storage-'));
    storage = new LocalStorageService(dir);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('scrive, legge e cancella un oggetto senza lasciare file temporanei', async () => {
    await storage.put(
      'assets/u1/a1/original.jpg',
      Buffer.from('dati'),
      'image/jpeg',
    );
    const obj = await storage.open('assets/u1/a1/original.jpg');
    expect(obj.size).toBe(4);
    expect(await text(obj.stream)).toBe('dati');
    expect(await readdir(path.join(dir, 'assets/u1/a1'))).toEqual([
      'original.jpg',
    ]);

    await storage.delete('assets/u1/a1/original.jpg');
    await expect(
      storage.open('assets/u1/a1/original.jpg'),
    ).rejects.toBeInstanceOf(StorageObjectNotFoundError);
    await expect(
      storage.delete('assets/u1/a1/original.jpg'),
    ).resolves.toBeUndefined();
  });

  it('rifiuta chiavi che escono dalla directory o non valide', async () => {
    for (const key of [
      '../evil',
      'assets/../../evil',
      '/etc/passwd',
      'a/./b',
      'a b',
      '',
    ]) {
      await expect(
        storage.put(key, Buffer.from('x'), 'text/plain'),
      ).rejects.toThrow(/Chiave di storage/);
    }
  });
});
