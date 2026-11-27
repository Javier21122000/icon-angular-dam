import { sanitizeOriginalName } from './file-name.util.js';
import { normalizeTag, normalizeTags } from './tags.util.js';

describe('normalizeTag/normalizeTags', () => {
  it('minuscolo, spazi compattati, niente duplicati o vuoti', () => {
    expect(normalizeTag('  Maniche   Corte ')).toBe('maniche corte');
    expect(normalizeTags(['Beige', 'beige ', '', 'T-Shirt'])).toEqual([
      'beige',
      't-shirt',
    ]);
  });
});

describe('sanitizeOriginalName', () => {
  it('conserva il nome senza percorsi né caratteri di controllo', () => {
    expect(sanitizeOriginalName('maglia-è.jpg')).toBe('maglia-è.jpg');
    expect(sanitizeOriginalName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeOriginalName('C:\\foto\\scatto.png')).toBe('scatto.png');
    expect(sanitizeOriginalName('a\u0000b.jpg')).toBe('ab.jpg');
    expect(sanitizeOriginalName('')).toBe('senza-nome');
    expect(sanitizeOriginalName(undefined)).toBe('senza-nome');
    expect(sanitizeOriginalName(`${'x'.repeat(300)}.jpg`)).toHaveLength(255);
  });
});
