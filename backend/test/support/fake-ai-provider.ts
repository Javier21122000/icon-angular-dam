import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

export interface CapturedRequest {
  headers: IncomingMessage['headers'];
  body: {
    model: string;
    messages: Array<{ role: string; content: unknown }>;
    response_format?: unknown;
    provider?: unknown;
  };
  raw: string;
}

type Handler = (
  res: ServerResponse,
  req: CapturedRequest,
) => void | Promise<void>;

export const VALID_OUTPUT = {
  color: 'beige',
  productType: 't-shirt',
  background: 'grigio neutro',
  shotType: 'still life',
  tags: ['maniche corte', 'girocollo'],
  description: 'T-shirt beige a girocollo con maniche corte.',
};

export const reply =
  (
    content: unknown,
    status = 200,
    headers: Record<string, string> = {},
  ): Handler =>
  (res) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(
      JSON.stringify(
        status === 200
          ? {
              model: 'test/vision',
              choices: [{ finish_reason: 'stop', message: { content } }],
            }
          : { error: { code: status, message: 'errore simulato' } },
      ),
    );
  };

export const ok = (output: unknown = VALID_OUTPUT) =>
  reply(JSON.stringify(output));
export const delayed =
  (ms: number, then: Handler = ok()): Handler =>
  async (res, req) => {
    await new Promise((r) => setTimeout(r, ms));
    if (!res.destroyed) await then(res, req);
  };

/**
 * Finto endpoint OpenRouter /chat/completions su localhost: i test esercitano
 * il vero flusso HTTP (timeout, 429, errori) senza servizi esterni.
 * Ogni richiesta consuma il prossimo handler in coda; a coda vuota risponde OK.
 */
export async function startFakeAiProvider() {
  const requests: CapturedRequest[] = [];
  const queue: Handler[] = [];
  /** Capacità del "modello": simula il filtro di routing di OpenRouter. */
  const capabilities = { zdr: true, jsonSchema: true };
  const routingError = (res: ServerResponse, message: string) => {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 404, message } }));
  };
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
        res.writeHead(404).end();
        return;
      }
      const captured = { headers: req.headers, body: JSON.parse(raw), raw };
      requests.push(captured);
      const provider = captured.body.provider as { zdr?: boolean } | undefined;
      const format = (
        captured.body.response_format as { type?: string } | undefined
      )?.type;
      if (provider?.zdr && !capabilities.zdr) {
        return routingError(
          res,
          'No endpoints found matching your data policy (Zero data retention).',
        );
      }
      if (format === 'json_schema' && !capabilities.jsonSchema) {
        return routingError(
          res,
          'No endpoints found that can handle the requested parameters.',
        );
      }
      void (queue.shift() ?? ok())(res, captured);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    /** Stesso server, percorso in stile Groq. */
    groqBaseUrl: `http://127.0.0.1:${port}/openai/v1`,
    requests,
    queue,
    capabilities,
    reset() {
      requests.length = 0;
      queue.length = 0;
      Object.assign(capabilities, { zdr: true, jsonSchema: true });
    },
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
