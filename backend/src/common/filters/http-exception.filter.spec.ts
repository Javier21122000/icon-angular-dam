import {
  type ArgumentsHost,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';

async function run(exception: unknown) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ complete: true }),
      getResponse: () => ({ status, headersSent: false }),
    }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  // la risposta parte dopo aver consumato il corpo della richiesta
  await new Promise((resolve) => setImmediate(resolve));
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('HttpExceptionFilter', () => {
  it('sostituisce i messaggi interni con quelli predefiniti', async () => {
    expect(await run(new NotFoundException('Cannot GET /x'))).toEqual({
      status: 404,
      body: {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Risorsa non trovata.',
      },
    });
  });

  it('mantiene codice e messaggio espliciti', async () => {
    const { body } = await run(
      new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'No.',
      }),
    );
    expect(body).toEqual({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'No.',
    });
  });

  it('inoltra details per gli errori di validazione', async () => {
    const { body } = await run(
      new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'Dati non validi.',
        details: ['a'],
      }),
    );
    expect(body.details).toEqual(['a']);
  });

  it('errori imprevisti: 500 senza dettagli interni', async () => {
    const { status, body } = await run(new Error('segreto interno'));
    expect(status).toBe(500);
    expect(body).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Errore interno del server.',
    });
  });
});
