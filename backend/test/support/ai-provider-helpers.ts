import type { CompletionRequest } from '../../src/ai/providers/ai-provider.js';

/** Helper condivisi dai test unitari dei provider (non usati dall'applicazione). */
export const OUTPUT = {
  color: 'nero',
  productType: 'borsa',
  background: 'bianco',
  shotType: 'still life',
  tags: ['tracolla'],
  description: 'Borsa nera con tracolla.',
};

export const REQUEST: CompletionRequest = {
  systemPrompt: 'ISTRUZIONI DI SISTEMA',
  userPrompt: 'Analizza la foto.',
  imageJpeg: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
  jsonSchema: { type: 'object' },
};

export const chat = (
  content: unknown = JSON.stringify(OUTPUT),
  extra: object = {},
  init?: ResponseInit,
) =>
  new Response(
    JSON.stringify({
      model: 'm',
      choices: [{ finish_reason: 'stop', message: { content } }],
      ...extra,
    }),
    init,
  );

export const failure = (
  status: number,
  headers: Record<string, string> = {},
  message = 'errore',
) =>
  new Response(JSON.stringify({ error: { code: status, message } }), {
    status,
    headers,
  });

export function mockFetch(responses: Array<Response | Error>) {
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error('nessuna risposta preparata');
    if (next instanceof Error) throw next;
    return next;
  });
}

export const bodyOf = (fetchMock: ReturnType<typeof mockFetch>, call = 0) =>
  JSON.parse(fetchMock.mock.calls[call][1]!.body as string);

export const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'NESSUN_ERRORE',
    (e: { code: string }) => e.code,
  );
