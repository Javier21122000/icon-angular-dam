export type SupportedFormat = 'jpeg' | 'png';
export type DetectedFormat =
  | {
      supported: true;
      format: SupportedFormat;
      mimeType: 'image/jpeg' | 'image/png';
    }
  | { supported: false; kind: 'raw' | 'other' };

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length &&
  bytes.every((b, i) => buf[offset + i] === b);

const ascii = (buf: Buffer, start: number, end: number) =>
  buf.subarray(start, end).toString('latin1');

/**
 * Riconosce il formato dai magic bytes, ignorando estensione e MIME dichiarato.
 * I RAW più comuni sono distinti per poter dare un messaggio dedicato.
 */
export function detectFormat(buf: Buffer): DetectedFormat {
  if (startsWith(buf, [0xff, 0xd8, 0xff])) {
    return { supported: true, format: 'jpeg', mimeType: 'image/jpeg' };
  }
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { supported: true, format: 'png', mimeType: 'image/png' };
  }
  const tiffLE = startsWith(buf, [0x49, 0x49, 0x2a, 0x00]); // II*\0: CR2, NEF, ARW, DNG, TIFF
  const tiffBE = startsWith(buf, [0x4d, 0x4d, 0x00, 0x2a]); // MM\0*: NEF, DNG, TIFF
  const orf = startsWith(buf, [0x49, 0x49, 0x52, 0x4f]); // Olympus ORF
  const rw2 = startsWith(buf, [0x49, 0x49, 0x55, 0x00]); // Panasonic RW2
  const raf = ascii(buf, 0, 15) === 'FUJIFILMCCD-RAW';
  const cr3 = ascii(buf, 4, 12) === 'ftypcrx ';
  if (tiffLE || tiffBE || orf || rw2 || raf || cr3) {
    // un TIFF generico non è supportato comunque: lo trattiamo come RAW/TIFF
    return { supported: false, kind: 'raw' };
  }
  return { supported: false, kind: 'other' };
}
