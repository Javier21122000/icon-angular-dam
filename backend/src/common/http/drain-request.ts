import type { Request } from 'express';

/**
 * Legge e scarta la parte non ancora letta del corpo della richiesta.
 *
 * Se l'API risponde prima di aver letto un upload (es. 401 o 429, verificati
 * prima di ricevere il file), Node chiude la connessione mentre il client sta
 * ancora inviando: il browser vede un errore di rete invece della risposta.
 * Consumare il corpo garantisce che il client riceva lo stato e gli header.
 *
 * Oltre `maxBytes` la connessione viene chiusa (protezione da corpi enormi).
 * @returns true se è ancora possibile rispondere.
 */
export function drainRequest(req: Request, maxBytes: number): Promise<boolean> {
  if (req.complete || req.readableEnded) return Promise.resolve(true);
  if (req.destroyed) return Promise.resolve(false);

  return new Promise((resolve) => {
    let seen = 0;
    const finish = (canRespond: boolean) => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onAbort);
      req.off('close', onAbort);
      resolve(canRespond);
    };
    const onData = (chunk: Buffer) => {
      seen += chunk.length;
      if (seen > maxBytes) {
        req.destroy();
        finish(false);
      }
    };
    const onEnd = () => finish(true);
    const onAbort = () => finish(req.complete);

    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onAbort);
    req.once('close', onAbort);
    req.resume();
  });
}
