import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Finto Supabase Storage (`/storage/v1`) su localhost, con la forma delle
 * risposte reali: oggetto assente → 400 { statusCode: "404", error: "not_found" },
 * duplicato senza upsert → 400 { statusCode: "409" }, chiave errata → 403.
 */
export async function startFakeSupabaseStorage(opts: {
  key: string;
  bucket: string;
}) {
  const objects = new Map<string, { data: Buffer; type: string }>();
  const state = {
    bucketPublic: false,
    bucketExists: true,
    failPutNumber: 0,
    puts: 0,
    /** Numero di cancellazioni che falliranno con 500. */
    failDeletes: 0,
  };
  const json = (
    res: import('node:http').ServerResponse,
    status: number,
    body: unknown,
  ) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (
        req.headers.authorization !== `Bearer ${opts.key}` ||
        req.headers.apikey !== opts.key
      ) {
        return json(res, 403, {
          statusCode: '403',
          error: 'Unauthorized',
          message: 'invalid signature',
        });
      }
      const url = new URL(req.url ?? '/', 'http://x');
      const path = decodeURIComponent(url.pathname);
      if (
        req.method === 'GET' &&
        path === `/storage/v1/bucket/${opts.bucket}`
      ) {
        if (!state.bucketExists)
          return json(res, 400, {
            statusCode: '404',
            error: 'Bucket not found',
          });
        return json(res, 200, {
          id: opts.bucket,
          name: opts.bucket,
          public: state.bucketPublic,
        });
      }
      const prefix = `/storage/v1/object/${opts.bucket}`;
      if (req.method === 'DELETE' && path === prefix && state.failDeletes > 0) {
        state.failDeletes--;
        return json(res, 500, { statusCode: '500', error: 'internal' });
      }
      if (req.method === 'DELETE' && path === prefix) {
        const { prefixes } = JSON.parse(body.toString()) as {
          prefixes: string[];
        };
        const removed = prefixes.filter((k) => objects.delete(k));
        return json(
          res,
          200,
          removed.map((name) => ({ name })),
        );
      }
      if (!path.startsWith(`${prefix}/`))
        return json(res, 404, { error: 'route not found' });
      const key = path.slice(prefix.length + 1);
      if (req.method === 'POST') {
        state.puts++;
        if (state.puts === state.failPutNumber) {
          return json(res, 500, { statusCode: '500', error: 'internal' });
        }
        if (objects.has(key) && req.headers['x-upsert'] !== 'true') {
          return json(res, 400, {
            statusCode: '409',
            error: 'Duplicate',
            message: 'The resource already exists',
          });
        }
        objects.set(key, {
          data: body,
          type: String(req.headers['content-type']),
        });
        return json(res, 200, { Key: `${opts.bucket}/${key}`, Id: 'x' });
      }
      if (req.method === 'GET') {
        const obj = objects.get(key);
        if (!obj)
          return json(res, 400, {
            statusCode: '404',
            error: 'not_found',
            message: 'Object not found',
          });
        res.writeHead(200, {
          'Content-Type': obj.type,
          'Content-Length': obj.data.length,
        });
        return res.end(obj.data);
      }
      json(res, 405, { error: 'method' });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    objects,
    state,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
