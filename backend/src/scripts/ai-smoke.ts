import 'reflect-metadata';
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { toAiImage } from '../ai/ai-image.js';
import { AiError } from '../ai/ai.errors.js';
import { AiService } from '../ai/ai.service.js';
import { buildAiProviders } from '../ai/providers/ai-provider.registry.js';
import {
  type EnvironmentVariables,
  validateEnv,
} from '../config/env.validation.js';

/**
 * `npm run ai:smoke`: poche analisi REALI verso il provider configurato, con
 * immagini SINTETICHE generate qui (disegni vettoriali, nessuna foto reale).
 * Stampa esito, latenza e dati estratti, per valutare qualità e affidabilità.
 * Usa la chiave in .env e consuma richieste del provider: eseguire con parsimonia.
 */
const W = 1200;
const H = 1500;
const svg = (body: string, bg: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`,
  );

/** Scene sintetiche con l'esito atteso, per un confronto qualitativo. */
/**
 * Valori accettati per campo (confronto per sottostringa, in minuscolo).
 * `null` = campo non valutato (es. categoria di un dettaglio di tessuto).
 */
interface Want {
  color: string[];
  product: string[] | null;
  background: string[] | null;
  shot: string;
}

const SCENES: Array<{ name: string; want: Want; image: Buffer }> = [
  {
    name: 't-shirt beige, still life su grigio',
    want: {
      color: ['beige', 'sabbia', 'crema', 'marrone chiaro'],
      product: ['t-shirt', 'maglietta'],
      background: ['grigio'],
      shot: 'still life',
    },
    image: svg(
      `<path d="M380 300 L500 250 Q600 330 700 250 L820 300 L960 470 L840 560 L800 520 L800 1180 L400 1180 L400 520 L360 560 L240 470 Z" fill="#d8c3a0" stroke="#b9a47f" stroke-width="6"/>
       <path d="M500 250 Q600 330 700 250" fill="none" stroke="#b9a47f" stroke-width="14"/>`,
      '#9a9a9a',
    ),
  },
  {
    name: 'borsa nera con tracolla su bianco',
    want: {
      color: ['nero'],
      product: ['borsa'],
      background: ['bianco'],
      shot: 'still life',
    },
    image: svg(
      `<path d="M430 620 Q600 220 770 620" fill="none" stroke="#151515" stroke-width="26"/>
       <rect x="330" y="600" width="540" height="460" rx="40" fill="#1c1c1c"/>
       <rect x="560" y="700" width="80" height="40" rx="8" fill="#b8a46a"/>`,
      '#ffffff',
    ),
  },
  {
    name: 'sneaker bianca con suola rossa su azzurro chiaro',
    want: {
      color: ['bianco'],
      product: ['sneakers', 'scarpe', 'sneaker', 'scarpa'],
      background: ['azzurro', 'celeste', 'blu chiaro'],
      shot: 'still life',
    },
    image: svg(
      `<path d="M200 900 Q260 700 480 690 L640 640 Q760 760 980 820 Q1040 840 1030 930 L200 930 Z" fill="#f4f4f4" stroke="#cfcfcf" stroke-width="6"/>
       <rect x="190" y="925" width="850" height="70" rx="30" fill="#c8252b"/>
       <path d="M520 720 L700 800 M500 760 L680 840 M480 800 L660 880" stroke="#9a9a9a" stroke-width="10"/>`,
      '#dcebf5',
    ),
  },
  {
    name: 'dettaglio di tessuto blu con cucitura e bottone',
    want: {
      color: ['blu'],
      product: null,
      background: null,
      shot: 'dettaglio',
    },
    image: svg(
      `<defs><pattern id="t" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#1f3f7a"/><path d="M0 12 H24 M12 0 V24" stroke="#284d92" stroke-width="3"/></pattern></defs>
       <rect width="100%" height="100%" fill="url(#t)"/>
       <path d="M600 0 V1500" stroke="#e8e0c8" stroke-width="8" stroke-dasharray="40 26"/>
       <circle cx="760" cy="750" r="90" fill="#efe9da" stroke="#c9bfa5" stroke-width="8"/>
       <circle cx="730" cy="720" r="12" fill="#8e846c"/><circle cx="790" cy="720" r="12" fill="#8e846c"/><circle cx="730" cy="780" r="12" fill="#8e846c"/><circle cx="790" cy="780" r="12" fill="#8e846c"/>`,
      '#1f3f7a',
    ),
  },
  {
    name: 'abito rosso su manichino, sfondo bianco',
    want: {
      color: ['rosso'],
      product: ['abito', 'vestito'],
      background: ['bianco'],
      shot: 'manichino',
    },
    image: svg(
      `<rect x="585" y="1180" width="30" height="230" fill="#555"/><rect x="470" y="1400" width="260" height="24" rx="12" fill="#555"/>
       <ellipse cx="600" cy="230" rx="60" ry="40" fill="#e9dcc8"/><rect x="575" y="150" width="50" height="90" fill="#e9dcc8"/>
       <path d="M470 260 Q600 230 730 260 L760 600 Q660 640 760 1180 L440 1180 Q540 640 440 600 Z" fill="#c0262d"/>`,
      '#ffffff',
    ),
  },
];

const env = validateEnv({ ...process.env });
if (env.AI_PROVIDER === 'disabled') {
  console.error('AI_PROVIDER deve indicare un provider per le analisi reali.');
  process.exit(1);
}
const config = new ConfigService<EnvironmentVariables, true>(env as never);
const ai = new AiService(config, buildAiProviders(config));
const pauseMs = Number(process.env.AI_SMOKE_PAUSE_MS ?? 6000);
const start = Math.max(0, Number(process.env.AI_SMOKE_START ?? 0));
const limit = Math.min(
  start + Number(process.env.AI_SMOKE_SCENES ?? SCENES.length),
  SCENES.length,
);

const hit = (value: string | null, accepted: string[] | null) =>
  accepted === null ? null : !!value && accepted.some((a) => value.includes(a));

console.log(
  `Provider ${ai.providerIds.join(' → ')} · max token ${env.AI_MAX_OUTPUT_TOKENS} · reasoning ${env.AI_DISABLE_REASONING ? 'disattivato' : 'default'} · ZDR ${env.AI_REQUIRE_ZDR ? 'obbligatoria' : 'non richiesta'} · data_collection ${env.AI_DATA_COLLECTION}\n`,
);
const results: Array<{
  ok: boolean;
  ms: number;
  points?: number;
  max?: number;
}> = [];
for (const [j, scene] of SCENES.slice(start, limit).entries()) {
  const i = start + j;
  const image = await toAiImage(await sharp(scene.image).png().toBuffer());
  const t0 = Date.now();
  try {
    const {
      analysis: a,
      model,
      usage,
      provider,
    } = await ai.analyzeImage(image);
    const ms = Date.now() - t0;
    const checks = {
      colore: hit(a.color, scene.want.color),
      categoria: hit(a.productType, scene.want.product),
      sfondo: hit(a.background, scene.want.background),
      scatto: a.shotType === scene.want.shot,
    };
    const valid = Object.values(checks).filter((v) => v !== null);
    const points = valid.filter(Boolean).length;
    results.push({ ok: true, ms, points, max: valid.length });
    const mark = (v: boolean | null) => (v === null ? '–' : v ? '✓' : '✗');
    console.log(
      `#${i + 1} ${scene.name} — OK in ${ms} ms · ${provider} · modello effettivo: ${model}`,
    );
    console.log(
      `   colore ${mark(checks.colore)} ${a.color} · categoria ${mark(checks.categoria)} ${a.productType} · sfondo ${mark(checks.sfondo)} ${a.background} · scatto ${mark(checks.scatto)} ${a.shotType} → ${points}/${valid.length}`,
    );
    console.log(
      `   token: prompt ${usage.promptTokens ?? '?'}, output ${usage.completionTokens ?? '?'}, reasoning ${usage.reasoningTokens ?? '?'} · finish_reason ${usage.finishReason ?? '?'} · provider ${usage.provider ?? '?'}`,
    );
    console.log(`   tag: ${a.tags.join(', ')}`);
    console.log(`   descrizione: ${a.description}\n`);
  } catch (error) {
    const ms = Date.now() - t0;
    results.push({ ok: false, ms });
    const code = error instanceof AiError ? error.code : 'ERRORE';
    console.log(
      `#${i + 1} ${scene.name} — ${code} in ${ms} ms: ${(error as Error).message}\n`,
    );
    // quota gratuita: al primo rate limit ci si ferma, senza insistere
    if (
      ['AI_RATE_LIMITED', 'AI_NO_COMPATIBLE_PROVIDER', 'AI_SUSPENDED'].includes(
        code,
      )
    ) {
      console.log(
        'Interrotto: provider non disponibile, nessuna ulteriore richiesta.\n',
      );
      break;
    }
  }
  if (i < limit - 1) await new Promise((r) => setTimeout(r, pauseMs));
}
const ok = results.filter((r) => r.ok);
const lat = ok.map((r) => r.ms).sort((x, y) => x - y);
const points = ok.reduce((sum, r) => sum + (r.points ?? 0), 0);
const max = ok.reduce((sum, r) => sum + (r.max ?? 0), 0);
console.log(
  `Riepilogo: ${ok.length}/${results.length} riuscite` +
    (max
      ? ` · correttezza ${points}/${max} (${Math.round((points / max) * 100)}%)`
      : '') +
    (lat.length
      ? ` · latenza min ${lat[0]} ms, mediana ${lat[Math.floor(lat.length / 2)]} ms, max ${lat.at(-1)} ms`
      : ''),
);
