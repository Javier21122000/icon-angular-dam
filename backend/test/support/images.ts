import sharp from 'sharp';

/**
 * Fixture sintetiche generate al volo: nessuna fotografia reale nel repository.
 * Il rumore rende le immagini poco comprimibili, come le foto vere.
 */
export function noisy(width: number, height: number) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#b08060',
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  });
}

export const jpegWithExif = (width = 1200, height = 800, orientation = 1) =>
  noisy(width, height)
    .jpeg({ quality: 90 })
    .withExif({
      IFD0: { Make: 'Canon', Model: 'EOS R5' },
      IFD2: { DateTimeOriginal: '2024:05:01 10:20:30' },
    })
    .withMetadata({ orientation })
    .toBuffer();

export const plainPng = (width = 600, height = 400) =>
  noisy(width, height).png().toBuffer();

/** Header JPEG valido ma dati interrotti a metà. */
export async function truncatedJpeg() {
  const full = await noisy(1200, 900).jpeg({ quality: 90 }).toBuffer();
  return full.subarray(0, Math.floor(full.length * 0.7));
}

/** Header di un Canon CR2 (TIFF little-endian + "CR"), sufficiente per il riconoscimento. */
export function fakeCr2() {
  const buf = Buffer.alloc(64);
  buf.set([
    0x49, 0x49, 0x2a, 0x00, 0x10, 0x00, 0x00, 0x00, 0x43, 0x52, 0x02, 0x00,
  ]);
  return buf;
}
