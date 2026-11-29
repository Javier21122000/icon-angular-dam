import { normalizeDisplayName } from './display-name.util.js';

const ok = (
  input: string,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
  original = 'IMG_0001.jpg',
) => {
  const r = normalizeDisplayName(input, mime, original);
  if (!r.ok) throw new Error(r.error);
  return r.name;
};
const error = (
  input: string,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
) => {
  const r = normalizeDisplayName(input, mime, 'IMG_0001.jpg');
  return r.ok ? null : r.error;
};

describe('normalizeDisplayName', () => {
  it("mantiene un'estensione coerente, anche in maiuscolo o .jpeg", () => {
    expect(ok('Tazzina rossa.jpg')).toBe('Tazzina rossa.jpg');
    expect(ok('Tazzina.JPEG')).toBe('Tazzina.JPEG');
    expect(ok('logo.png', 'image/png', 'a.png')).toBe('logo.png');
  });

  it("aggiunge l'estensione mancante (quella originale se compatibile)", () => {
    expect(ok('Tazzina rossa')).toBe('Tazzina rossa.jpg');
    expect(ok('Tazzina', 'image/jpeg', 'scatto.JPEG')).toBe('Tazzina.JPEG');
    expect(ok('Logo', 'image/png', 'falso.jpg')).toBe('Logo.png');
    // un punto nel nome non è un'estensione immagine
    expect(ok('Collezione v2.1')).toBe('Collezione v2.1.jpg');
  });

  it('normalizza Unicode e spazi, conserva accenti', () => {
    expect(ok('  Maglia   perché  ')).toBe('Maglia perché.jpg');
    expect(ok('Café')).toBe('Café.jpg'); // NFD → NFC
  });

  it('rifiuta estensioni di altri formati immagine', () => {
    expect(error('foto.png')).toMatch(/\.png non coerente.*\.jpg o \.jpeg/);
    expect(error('foto.jpg', 'image/png')).toMatch(/non coerente/);
    expect(error('foto.CR2')).toMatch(/non coerente/);
    expect(error('foto.webp')).toMatch(/non coerente/);
  });

  it('rifiuta vuoti, caratteri di controllo, separatori e caratteri vietati', () => {
    for (const bad of [
      '',
      '   ',
      'a\u0000b',
      'riga\nnuova',
      '../segreto',
      'a/b',
      'a\\b',
      'C:x',
      'a*b',
      'a?b',
      'a"b',
      'a<b',
      'a>b',
      'a|b',
      '.nascosto',
      '...',
    ]) {
      expect(error(bad)).not.toBeNull();
    }
  });

  it('al massimo 255 caratteri, estensione inclusa', () => {
    expect(ok(`${'a'.repeat(251)}.jpg`)).toHaveLength(255);
    expect(error(`${'a'.repeat(252)}.jpg`)).toMatch(/255/);
    // l'estensione aggiunta conta nel limite
    expect(error('a'.repeat(252))).toMatch(/255/);
  });
});
