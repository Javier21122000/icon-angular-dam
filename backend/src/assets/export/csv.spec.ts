import { CSV_BOM, csvCell, toCsv } from './csv.js';

describe('CSV', () => {
  it('racchiude ogni campo tra virgolette e raddoppia quelle interne', () => {
    expect(csvCell('semplice')).toBe('"semplice"');
    expect(csvCell('con "virgolette"')).toBe('"con ""virgolette"""');
    expect(csvCell('a;b, c')).toBe('"a;b, c"');
    expect(csvCell('riga 1\nriga 2\r\n')).toBe('"riga 1\nriga 2\r\n"');
    expect(csvCell(null)).toBe('""');
  });

  it('neutralizza le celle interpretabili come formule', () => {
    for (const v of ['=1+1', '+39 123', '-2', '@SUM(A1)', '\tx', '\rx']) {
      expect(csvCell(v)).toBe(`"'${v}"`);
    }
    expect(csvCell('a=b')).toBe('"a=b"');
  });

  it('BOM UTF-8, separatore ";", righe CRLF, accenti preservati', () => {
    const csv = toCsv(['Nome', 'Stato'], [['maglia-è.jpg', 'Approvata']]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(
      `${CSV_BOM}"Nome";"Stato"\r\n"maglia-è.jpg";"Approvata"\r\n`,
    );
  });
});
