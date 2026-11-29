import {
  AiOutputValidationError,
  extractJson,
  validateAiOutput,
} from './ai-analysis.js';

const valid = {
  color: 'Beige',
  productType: 'T-Shirt',
  background: 'grigio neutro',
  shotType: 'Still Life',
  tags: ['maniche corte', 'Girocollo', 'beige'],
  description: 'T-shirt beige a girocollo con maniche corte.',
};

describe('validateAiOutput', () => {
  it('normalizza e unisce colore, prodotto e sfondo ai tag, senza duplicati', () => {
    expect(validateAiOutput(valid)).toEqual({
      color: 'beige',
      productType: 't-shirt',
      background: 'grigio neutro',
      shotType: 'still life',
      tags: [
        'beige',
        't-shirt',
        'grigio neutro',
        'still life',
        'maniche corte',
        'girocollo',
      ],
      description: 'T-shirt beige a girocollo con maniche corte.',
    });
  });

  it('accetta null e stringhe vuote come dato non determinabile', () => {
    expect(
      validateAiOutput({
        color: null,
        productType: '  ',
        background: null,
        shotType: null,
        tags: [],
        description: null,
      }),
    ).toEqual({
      color: null,
      productType: null,
      background: null,
      shotType: null,
      tags: [],
      description: null,
    });
  });

  it.each([
    ['campi extra', { ...valid, brand: 'Acme' }],
    [
      'campo mancante',
      { color: 'rosso', productType: null, background: null, tags: [] },
    ],
    [
      'shotType mancante',
      Object.fromEntries(
        Object.entries(valid).filter(([k]) => k !== 'shotType'),
      ),
    ],
    ['shotType non ammesso', { ...valid, shotType: 'flat lay' }],
    ['shotType non stringa', { ...valid, shotType: 2 }],
    ['tipo errato', { ...valid, color: 3 }],
    ['tags non array', { ...valid, tags: 'beige' }],
    ['tag non stringa', { ...valid, tags: ['ok', 1] }],
    [
      'troppi tag',
      { ...valid, tags: Array.from({ length: 16 }, (_, i) => `t${i}`) },
    ],
    ['tag troppo lungo', { ...valid, tags: ['x'.repeat(51)] }],
    ['descrizione troppo lunga', { ...valid, description: 'a'.repeat(301) }],
    ['più di due frasi', { ...valid, description: 'Uno. Due. Tre.' }],
    ['array', [valid]],
    ['null', null],
  ])('rifiuta: %s', (_label, input) => {
    expect(() => validateAiOutput(input)).toThrow(AiOutputValidationError);
  });
});

it.each(['su modello', 'manichino', 'still life', 'dettaglio'])(
  'accetta la tipologia di scatto "%s" e la aggiunge ai tag',
  (shotType) => {
    const res = validateAiOutput({
      ...valid,
      shotType: shotType.toUpperCase(),
    });
    expect(res.shotType).toBe(shotType);
    expect(res.tags).toContain(shotType);
  },
);

describe('extractJson', () => {
  it('legge JSON semplice o in un blocco ```json', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('rifiuta testo non JSON', () => {
    expect(() => extractJson('Ecco la risposta: {"a":1}')).toThrow(
      AiOutputValidationError,
    );
  });
});
