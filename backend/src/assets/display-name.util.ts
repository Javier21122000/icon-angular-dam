/** Estensioni ammesse per formato; la prima è quella canonica. */
const EXTENSIONS: Record<'image/jpeg' | 'image/png', string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};
const ALL_IMAGE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'tif',
  'tiff',
  'heic',
  'heif',
  'bmp',
  'cr2',
  'cr3',
  'nef',
  'arw',
  'dng',
  'raf',
  'orf',
  'rw2',
];

export const DISPLAY_NAME_MAX = 255;

// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;
/** Separatori di percorso e caratteri non ammessi nei nomi file (Windows incluso). */
const FORBIDDEN = /[\\/:*?"<>|]/;

export type DisplayNameResult =
  { ok: true; name: string } | { ok: false; error: string };

/**
 * Valida e normalizza il nuovo nome visualizzato di una foto.
 * - Unicode NFC, spazi esterni rimossi e interni compattati;
 * - niente caratteri di controllo, separatori di percorso o caratteri vietati
 *   nei nomi file, niente nomi composti solo da punti;
 * - estensione coerente con il formato reale: se manca viene aggiunta (quella
 *   del nome originale, se compatibile, altrimenti la canonica); se è di
 *   un altro formato immagine il nome è rifiutato;
 * - al massimo 255 caratteri, estensione inclusa.
 */
export function normalizeDisplayName(
  input: string,
  mimeType: 'image/jpeg' | 'image/png',
  originalName: string,
): DisplayNameResult {
  const raw = input.normalize('NFC');
  // prima della compattazione degli spazi: a capo e tab non diventano spazi validi
  if (CONTROL_CHARS.test(raw)) {
    return { ok: false, error: 'Il nome contiene caratteri non ammessi.' };
  }
  const name = raw.trim().replace(/ {2,}/g, ' ');
  if (!name) return { ok: false, error: 'Il nome non può essere vuoto.' };
  if (FORBIDDEN.test(name)) {
    return { ok: false, error: 'Il nome non può contenere \\ / : * ? " < > |' };
  }
  if (/^\.+$/.test(name) || name.startsWith('.')) {
    return { ok: false, error: 'Il nome non può iniziare con un punto.' };
  }

  const allowed = EXTENSIONS[mimeType];
  const match = /\.([^.\s]{1,10})$/.exec(name);
  const ext = match?.[1].toLowerCase();
  let result = name;
  if (ext && allowed.includes(ext)) {
    // estensione coerente: mantenuta così com'è (anche in maiuscolo)
  } else if (ext && ALL_IMAGE_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      error: `Estensione .${ext} non coerente con il formato della foto (${allowed.map((e) => `.${e}`).join(' o ')}).`,
    };
  } else {
    const originalExt = /\.([^.]+)$/.exec(originalName)?.[1];
    const suffix =
      originalExt && allowed.includes(originalExt.toLowerCase())
        ? originalExt
        : allowed[0];
    result = `${name}.${suffix}`;
  }
  if (result.length > DISPLAY_NAME_MAX) {
    return {
      ok: false,
      error: `Il nome non può superare ${DISPLAY_NAME_MAX} caratteri, estensione inclusa.`,
    };
  }
  return { ok: true, name: result };
}
