import sharp from 'sharp';

/** Lato lungo dell'immagine inviata all'AI: sufficiente per l'analisi, leggera da trasmettere. */
export const AI_IMAGE_MAX_SIDE = 1024;

/**
 * JPEG ridotto per l'analisi: niente ingrandimenti, trasparenza su bianco,
 * nessun metadato (Sharp li rimuove per default).
 */
export function toAiImage(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .resize({
      width: AI_IMAGE_MAX_SIDE,
      height: AI_IMAGE_MAX_SIDE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 80 })
    .toBuffer();
}
