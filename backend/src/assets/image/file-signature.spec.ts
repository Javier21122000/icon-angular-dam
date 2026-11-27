import { detectFormat } from './file-signature.js';

const bytes = (...b: number[]) => Buffer.from([...b, ...Array(16).fill(0)]);

describe('detectFormat', () => {
  it('riconosce JPEG e PNG dai magic bytes', () => {
    expect(detectFormat(bytes(0xff, 0xd8, 0xff, 0xe0))).toMatchObject({
      supported: true,
      format: 'jpeg',
      mimeType: 'image/jpeg',
    });
    expect(
      detectFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toMatchObject({ supported: true, format: 'png', mimeType: 'image/png' });
  });

  it('distingue i RAW (CR2/NEF/ARW/DNG/TIFF, CR3, RAF, ORF, RW2)', () => {
    const raws = [
      bytes(0x49, 0x49, 0x2a, 0x00, 0x10, 0, 0, 0, 0x43, 0x52),
      bytes(0x4d, 0x4d, 0x00, 0x2a),
      bytes(0x49, 0x49, 0x52, 0x4f),
      bytes(0x49, 0x49, 0x55, 0x00),
      Buffer.from('FUJIFILMCCD-RAW 0201'),
      Buffer.concat([
        Buffer.from([0, 0, 0, 0x18]),
        Buffer.from('ftypcrx '),
        Buffer.alloc(8),
      ]),
    ];
    for (const raw of raws) {
      expect(detectFormat(raw)).toEqual({ supported: false, kind: 'raw' });
    }
  });

  it('rifiuta altri formati e file troppo corti', () => {
    for (const other of [
      Buffer.from('GIF89a........'),
      Buffer.from('RIFF....WEBPVP8 '),
      Buffer.from('ciao, sono un file di testo'),
      Buffer.from([0xff, 0xd8]),
      Buffer.alloc(0),
    ]) {
      expect(detectFormat(other)).toEqual({ supported: false, kind: 'other' });
    }
  });
});
