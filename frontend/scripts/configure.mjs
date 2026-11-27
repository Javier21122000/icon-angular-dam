import { mkdirSync, writeFileSync } from 'node:fs';
const apiBaseUrl = (process.env.API_BASE_URL || '/api').replace(/\/+$/, '');
if (!/^https?:\/\/[^\s]+$/.test(apiBaseUrl) && !/^\/(?!\/)[^\s]*$/.test(apiBaseUrl)) {
  throw new Error('API_BASE_URL deve essere un percorso assoluto o un URL HTTP(S).');
}
mkdirSync('src/app/core/api', { recursive: true });
writeFileSync(
  'src/app/core/api/api.generated.ts',
  `// Generato da scripts/configure.mjs; nessun segreto.\nexport const apiBaseUrl = ${JSON.stringify(apiBaseUrl)};\n`,
);
writeFileSync(
  'proxy.generated.json',
  JSON.stringify(
    {
      '/api/**': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
    null,
    2,
  ),
);
