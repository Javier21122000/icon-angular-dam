import { normalizeTag, normalizeTags } from '../assets/tags.util.js';

/** Output dell'AI dopo validazione e normalizzazione. */
/** Tipologie di scatto riconosciute: finiscono nei tag. */
export const SHOT_TYPES = [
  'su modello',
  'manichino',
  'still life',
  'dettaglio',
] as const;
export type ShotType = (typeof SHOT_TYPES)[number];

export interface AiAnalysis {
  color: string | null;
  productType: string | null;
  background: string | null;
  /** Tipologia di scatto; non ha una colonna propria, viene aggiunta ai tag. */
  shotType: ShotType | null;
  /** Normalizzati e senza duplicati; includono colore, prodotto, sfondo e tipologia di scatto. */
  tags: string[];
  description: string | null;
}

export const AI_LIMITS = {
  color: 50,
  productType: 100,
  background: 100,
  tag: 50,
  maxModelTags: 15,
  maxTags: 20,
  description: 300,
  descriptionSentences: 2,
} as const;

/** JSON Schema chiesto al provider (structured output). L'output viene comunque validato. */
export const AI_OUTPUT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'color',
    'productType',
    'background',
    'shotType',
    'tags',
    'description',
  ],
  properties: {
    color: { type: ['string', 'null'], maxLength: AI_LIMITS.color },
    productType: { type: ['string', 'null'], maxLength: AI_LIMITS.productType },
    background: { type: ['string', 'null'], maxLength: AI_LIMITS.background },
    shotType: { type: ['string', 'null'], enum: [...SHOT_TYPES, null] },
    tags: {
      type: 'array',
      maxItems: AI_LIMITS.maxModelTags,
      items: { type: 'string', maxLength: AI_LIMITS.tag },
    },
    description: { type: ['string', 'null'], maxLength: AI_LIMITS.description },
  },
} as const;

export class AiOutputValidationError extends Error {}

const KEYS = [
  'color',
  'productType',
  'background',
  'shotType',
  'tags',
  'description',
];
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** Estrae il JSON anche se il modello lo racchiude in un blocco ```json ... ```. */
export function extractJson(content: string): unknown {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  try {
    return JSON.parse(fenced ? fenced[1] : trimmed);
  } catch {
    throw new AiOutputValidationError('La risposta non è JSON valido');
  }
}

function text(value: unknown, field: string, max: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new AiOutputValidationError(
      `${field} deve essere una stringa o null`,
    );
  }
  const cleaned = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length > max) {
    throw new AiOutputValidationError(`${field} supera ${max} caratteri`);
  }
  return cleaned === '' ? null : cleaned;
}

/**
 * Valida rigorosamente l'oggetto prodotto dal modello: esattamente i cinque
 * campi previsti, tipi e lunghezze corretti, descrizione di al massimo due
 * frasi. Nessun valore viene inventato o completato: in caso di dubbio l'intera
 * risposta è rifiutata.
 */
export function validateAiOutput(raw: unknown): AiAnalysis {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AiOutputValidationError(
      'La risposta deve essere un oggetto JSON',
    );
  }
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  const extra = keys.filter((k) => !KEYS.includes(k));
  const missing = KEYS.filter((k) => !keys.includes(k));
  if (extra.length || missing.length) {
    throw new AiOutputValidationError(
      `Campi non conformi (extra: ${extra.join(',') || '-'}; mancanti: ${missing.join(',') || '-'})`,
    );
  }

  const colorText = text(obj.color, 'color', AI_LIMITS.color);
  const productText = text(
    obj.productType,
    'productType',
    AI_LIMITS.productType,
  );
  const background = text(obj.background, 'background', AI_LIMITS.background);
  const description = text(
    obj.description,
    'description',
    AI_LIMITS.description,
  );
  const shotText = text(obj.shotType, 'shotType', 20);
  const shotType = shotText ? normalizeTag(shotText) : null;
  if (
    shotType !== null &&
    !(SHOT_TYPES as readonly string[]).includes(shotType)
  ) {
    throw new AiOutputValidationError(`shotType non ammesso: ${shotType}`);
  }
  const color = colorText ? normalizeTag(colorText) : null;
  const productType = productText ? normalizeTag(productText) : null;

  if (description) {
    const sentences = description.match(/[.!?…]+(?=\s|$)/g)?.length ?? 1;
    if (sentences > AI_LIMITS.descriptionSentences) {
      throw new AiOutputValidationError('description supera due frasi');
    }
  }

  if (!Array.isArray(obj.tags) || obj.tags.length > AI_LIMITS.maxModelTags) {
    throw new AiOutputValidationError(
      `tags deve essere un array di al massimo ${AI_LIMITS.maxModelTags} stringhe`,
    );
  }
  const modelTags = obj.tags.map(
    (t, i) => text(t, `tags[${i}]`, AI_LIMITS.tag) ?? '',
  );

  // colore, prodotto, sfondo e tipologia di scatto fanno parte anche dei tag
  const tags = normalizeTags([
    ...[color, productType, background, shotType].filter(
      (v): v is string => !!v,
    ),
    ...modelTags,
  ]).filter((t) => t.length <= AI_LIMITS.tag);
  if (tags.length > AI_LIMITS.maxTags) {
    throw new AiOutputValidationError('Troppi tag');
  }

  return {
    color,
    productType,
    background,
    shotType: shotType as ShotType | null,
    tags,
    description,
  };
}
