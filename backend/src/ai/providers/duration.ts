/**
 * Durate degli header di rate limit, es. "2m59.56s", "7.66s", "1h2m", "250ms".
 * @returns millisecondi, oppure undefined se il formato non è riconosciuto.
 */
export function parseDurationMs(
  value: string | null | undefined,
): number | undefined {
  if (!value) return undefined;
  const text = value.trim();
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text) * 1000; // secondi semplici
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let consumed = 0;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    total +=
      m[2] === 'h'
        ? n * 3_600_000
        : m[2] === 'm'
          ? n * 60_000
          : m[2] === 's'
            ? n * 1000
            : n;
    consumed += m[0].length;
  }
  return consumed === text.length && consumed > 0
    ? Math.ceil(total)
    : undefined;
}
