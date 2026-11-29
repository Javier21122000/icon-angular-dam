import 'reflect-metadata';
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { AiCompatibilityService } from '../ai/ai-compatibility.service.js';
import { configuredProviderIds } from '../ai/providers/ai-provider.registry.js';
import {
  type EnvironmentVariables,
  validateEnv,
} from '../config/env.validation.js';

/**
 * `npm run ai:check`: verifica la compatibilità del modello configurato
 * (immagini, formato di output, ZDR) dai metadati pubblici di OpenRouter.
 * Non invia la chiave né immagini. Esce con codice 1 se non è compatibile.
 */
// copia semplice, come fa ConfigModule: process.env è un oggetto speciale
const env = validateEnv({ ...process.env });
const config = new ConfigService<EnvironmentVariables, true>(
  env as unknown as Record<string, unknown>,
);
const service = new AiCompatibilityService(config);
const ids = configuredProviderIds(config);
console.log(`Provider configurati: ${ids.join(' → ') || 'nessuno'}\n`);
if (ids.includes('groq')) {
  const g = await service.checkGroq();
  console.log(
    `[groq] modello ${g.model} · trovato ${g.found ? 'sì' : 'no'} · attivo ${g.active ?? '?'} · contesto ${g.contextWindow ?? '?'}`,
  );
  console.log(
    g.problems.length
      ? `[groq] NON utilizzabile: ${g.problems.join('; ')}\n`
      : '[groq] utilizzabile (capacità visive da verificare con ai:smoke)\n',
  );
  if (g.problems.length) process.exitCode = 1;
}
if (!ids.includes('openrouter')) process.exit();
console.log('[openrouter]');
const report = await service.check();

console.log(`Modello: ${report.model}`);
console.log(
  `Formato richiesto: ${report.responseFormat} · ZDR: ${report.requireZdr ? 'obbligatoria' : 'non richiesta'}`,
);
console.log(
  `Trovato: ${report.modelFound ? 'sì' : 'no'} · Input immagini: ${report.imageInput ? 'sì' : 'no'}`,
);
for (const e of report.endpoints) {
  const ok = report.eligible.includes(e) ? '✓' : '✗';
  console.log(
    `  ${ok} ${e.provider} (${e.tag}) · JSON: ${e.jsonObject ? 'sì' : 'no'} · JSON Schema: ${e.jsonSchema ? 'sì' : 'no'} · ZDR: ${e.zdr ? 'sì' : 'no'}`,
  );
}
if (report.router) {
  console.log(
    '\nRouter: il modello viene scelto da OpenRouter a ogni richiesta; verifica possibile solo con chiamate reali.',
  );
} else if (report.compatible) {
  console.log(
    `\nCompatibile: ${report.eligible.length} endpoint utilizzabili.`,
  );
} else {
  console.log(
    `\nNON compatibile: ${report.problems.join('; ') || 'nessun endpoint utilizzabile'}`,
  );
  process.exitCode = 1;
}
