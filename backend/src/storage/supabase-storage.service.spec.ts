import { text } from 'node:stream/consumers';
import { startFakeSupabaseStorage } from '../../test/support/fake-supabase-storage.js';
import { StorageObjectNotFoundError } from './storage.service.js';
import {
  StorageConfigurationError,
  SupabaseStorageService,
} from './supabase-storage.service.js';

describe('SupabaseStorageService (contro un finto Supabase Storage)', () => {
  const KEY = 'service-role-di-test';
  const BUCKET = 'icon-assets';
  let fake: Awaited<ReturnType<typeof startFakeSupabaseStorage>>;
  let storage: SupabaseStorageService;

  beforeAll(async () => {
    fake = await startFakeSupabaseStorage({ key: KEY, bucket: BUCKET });
  });
  afterAll(() => fake.close());
  beforeEach(() => {
    fake.objects.clear();
    Object.assign(fake.state, {
      bucketPublic: false,
      bucketExists: true,
      failPutNumber: 0,
      puts: 0,
    });
    storage = new SupabaseStorageService({
      url: `${fake.url}/`,
      serviceRoleKey: KEY,
      bucket: BUCKET,
      timeoutMs: 2000,
    });
  });

  it('scrive, legge e cancella un oggetto; cancellare due volte non è un errore', async () => {
    await storage.put(
      'assets/u1/a1/original.jpg',
      Buffer.from('dati'),
      'image/jpeg',
    );
    expect(fake.objects.get('assets/u1/a1/original.jpg')).toMatchObject({
      type: 'image/jpeg',
    });

    const obj = await storage.open('assets/u1/a1/original.jpg');
    expect(obj.size).toBe(4);
    expect(await text(obj.stream)).toBe('dati');

    await storage.delete('assets/u1/a1/original.jpg');
    await storage.delete('assets/u1/a1/original.jpg');
    expect(fake.objects.size).toBe(0);
  });

  it('oggetto assente (400 con statusCode "404"): StorageObjectNotFoundError', async () => {
    await expect(
      storage.open('assets/u1/a1/preview.webp'),
    ).rejects.toBeInstanceOf(StorageObjectNotFoundError);
  });

  it('non sovrascrive mai un oggetto esistente', async () => {
    await storage.put(
      'assets/u1/a1/thumbnail.webp',
      Buffer.from('a'),
      'image/webp',
    );
    await expect(
      storage.put(
        'assets/u1/a1/thumbnail.webp',
        Buffer.from('b'),
        'image/webp',
      ),
    ).rejects.toThrow(/HTTP 400/);
    expect(
      fake.objects.get('assets/u1/a1/thumbnail.webp')!.data.toString(),
    ).toBe('a');
  });

  it('rifiuta chiavi non valide prima di qualsiasi richiesta', async () => {
    await expect(
      storage.put('../evil', Buffer.from('x'), 'text/plain'),
    ).rejects.toThrow(/Chiave di storage/);
    expect(fake.state.puts).toBe(0);
  });

  it('verifica del bucket: privato ok; pubblico, inesistente o chiave errata → errore', async () => {
    await expect(storage.verifyBucket()).resolves.toBeUndefined();

    fake.state.bucketPublic = true;
    await expect(storage.verifyBucket()).rejects.toThrow(/pubblico/);

    fake.state.bucketPublic = false;
    fake.state.bucketExists = false;
    await expect(storage.verifyBucket()).rejects.toBeInstanceOf(
      StorageConfigurationError,
    );

    const wrongKey = new SupabaseStorageService({
      url: fake.url,
      serviceRoleKey: 'sbagliata',
      bucket: BUCKET,
      timeoutMs: 2000,
    });
    await expect(wrongKey.verifyBucket()).rejects.toThrow(/chiave non valida/);
  });

  it("errore di rete in verifica: non blocca l'avvio", async () => {
    const offline = new SupabaseStorageService({
      url: 'http://127.0.0.1:9',
      serviceRoleKey: KEY,
      bucket: BUCKET,
      timeoutMs: 500,
    });
    await expect(offline.verifyBucket()).resolves.toBeUndefined();
  });
});
