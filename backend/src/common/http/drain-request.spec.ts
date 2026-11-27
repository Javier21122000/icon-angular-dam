import { PassThrough } from 'node:stream';
import type { Request } from 'express';
import { drainRequest } from './drain-request.js';

const fakeRequest = () => {
  const stream = new PassThrough() as PassThrough & { complete: boolean };
  stream.complete = false;
  stream.on('end', () => (stream.complete = true));
  return stream;
};

describe('drainRequest', () => {
  it('risponde subito se il corpo è già stato letto', async () => {
    await expect(drainRequest({ complete: true } as Request, 10)).resolves.toBe(
      true,
    );
  });

  it('consuma il corpo residuo e poi consente la risposta', async () => {
    const req = fakeRequest();
    const done = drainRequest(req as unknown as Request, 1024);
    req.write(Buffer.alloc(500));
    req.end(Buffer.alloc(500));
    await expect(done).resolves.toBe(true);
  });

  it('oltre il limite chiude la connessione', async () => {
    const req = fakeRequest();
    const done = drainRequest(req as unknown as Request, 100);
    req.write(Buffer.alloc(200));
    await expect(done).resolves.toBe(false);
    expect(req.destroyed).toBe(true);
  });
});
