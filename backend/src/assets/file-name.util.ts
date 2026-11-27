import path from 'node:path';

// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/**
 * Nome originale conservato solo come metadato (mai usato come percorso):
 * senza directory, senza caratteri di controllo, max 255 caratteri.
 */
export function sanitizeOriginalName(name: string | undefined): string {
  const base = path.posix.basename((name ?? '').replace(/\\/g, '/'));
  const cleaned = base.replace(CONTROL_CHARS, '').trim();
  return cleaned ? cleaned.slice(0, 255) : 'senza-nome';
}
