/**
 * CSV pensato per Excel con impostazioni italiane:
 * - separatore ";" (con "," Excel in italiano mette tutto in una colonna);
 * - BOM UTF-8, così gli accenti sono letti correttamente;
 * - righe CRLF;
 * - ogni campo tra virgolette, con le virgolette interne raddoppiate:
 *   separatori, virgolette e a capo restano dentro la cella;
 * - celle che iniziano con = + - @ tab o CR precedute da un apostrofo, così
 *   Excel non le interpreta come formule (CSV/formula injection).
 */
export const CSV_SEPARATOR = ';';
export const CSV_BOM = '﻿';

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | null | undefined): string {
  let text = value ?? '';
  if (FORMULA_START.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(
  header: string[],
  rows: Array<Array<string | null>>,
): string {
  const lines = [header, ...rows].map((r) =>
    r.map(csvCell).join(CSV_SEPARATOR),
  );
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}
