import sharp from 'sharp';
import { cleanExifText, extractExif, parseExifDate } from './exif.js';

describe('parseExifDate', () => {
  it('converte il formato EXIF', () => {
    expect(parseExifDate('2024:05:01 10:20:30')).toBe('2024-05-01 10:20:30');
  });

  it('restituisce null per valori assenti, a zero o impossibili', () => {
    for (const v of [
      undefined,
      null,
      42,
      '',
      '0000:00:00 00:00:00',
      '2024:02:31 10:00:00',
      '2024:13:01 10:00:00',
      '2024-05-01',
      '    :  :     :  :  ',
    ]) {
      expect(parseExifDate(v)).toBeNull();
    }
  });
});

describe('cleanExifText', () => {
  it('rimuove caratteri di controllo e spazi superflui', () => {
    expect(cleanExifText('  Canon\u0000\u0000 ')).toBe('Canon');
    expect(cleanExifText('EOS   R5')).toBe('EOS R5');
    expect(cleanExifText('\u0000')).toBeNull();
    expect(cleanExifText(5)).toBeNull();
    expect(cleanExifText('x'.repeat(300))).toHaveLength(100);
  });
});

describe('extractExif', () => {
  it('legge data di scatto, marca e modello', async () => {
    const jpg = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#fff' },
    })
      .jpeg()
      .withExif({
        IFD0: {
          Make: 'Canon',
          Model: 'EOS R5',
          DateTime: '2025:01:01 00:00:00',
        },
        IFD2: { DateTimeOriginal: '2024:05:01 10:20:30' },
      })
      .toBuffer();
    await expect(extractExif(jpg)).resolves.toEqual({
      capturedAt: '2024-05-01 10:20:30',
      cameraMake: 'Canon',
      cameraModel: 'EOS R5',
    });
  });

  it('non usa la data di modifica (ModifyDate) come data di scatto', async () => {
    const jpg = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#fff' },
    })
      .jpeg()
      .withExif({ IFD0: { Make: 'Nikon', DateTime: '2025:01:01 00:00:00' } })
      .toBuffer();
    await expect(extractExif(jpg)).resolves.toEqual({
      capturedAt: null,
      cameraMake: 'Nikon',
      cameraModel: null,
    });
  });

  it('EXIF assenti o file non interpretabile: tutti null, nessun errore', async () => {
    const png = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const empty = { capturedAt: null, cameraMake: null, cameraModel: null };
    await expect(extractExif(png)).resolves.toEqual(empty);
    await expect(extractExif(Buffer.from("non un'immagine"))).resolves.toEqual(
      empty,
    );
  });
});
