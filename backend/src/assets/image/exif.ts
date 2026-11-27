import exifr from 'exifr';

// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export interface ExifData {
  /** "YYYY-MM-DD HH:mm:ss": ora locale della fotocamera, senza fuso. */
  capturedAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
}

const EMPTY: ExifData = {
  capturedAt: null,
  cameraMake: null,
  cameraModel: null,
};

/**
 * Converte una data EXIF ("YYYY:MM:DD HH:mm:ss") in "YYYY-MM-DD HH:mm:ss".
 * Valori assenti, a zero o impossibili (es. 31 febbraio) diventano null:
 * la data di scatto non viene mai inventata o "corretta".
 */
export function parseExifDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(
    value.trim(),
  );
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (y < 1900 || y > 2100) return null;
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const valid =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d &&
    date.getUTCHours() === h &&
    date.getUTCMinutes() === mi &&
    date.getUTCSeconds() === s;
  if (!valid) return null;
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
}

/** Testo EXIF ripulito: niente caratteri di controllo, max 100 caratteri, vuoto → null. */
export function cleanExifText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 100) : null;
}

/**
 * Legge data di scatto e fotocamera. L'assenza o la corruzione degli EXIF non
 * invalida il file: in quel caso tutti i campi sono null.
 * Data: DateTimeOriginal, altrimenti CreateDate (digitalizzazione); mai ModifyDate.
 */
export async function extractExif(buffer: Buffer): Promise<ExifData> {
  try {
    const raw = (await exifr.parse(buffer, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model'],
      reviveValues: false,
    })) as Record<string, unknown> | undefined;
    if (!raw) return EMPTY;
    return {
      capturedAt:
        parseExifDate(raw.DateTimeOriginal) ?? parseExifDate(raw.CreateDate),
      cameraMake: cleanExifText(raw.Make),
      cameraModel: cleanExifText(raw.Model),
    };
  } catch {
    return EMPTY;
  }
}
