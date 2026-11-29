# ICON — backend

API REST di ICON: NestJS 12 (ESM) su Express, TypeORM e PostgreSQL, Sharp ed exifr per le immagini, storage locale o Supabase, analisi AI con Groq/OpenRouter. In produzione serve anche il frontend Angular compilato sullo stesso dominio.

- Contratto implementato: [docs/API.md](../docs/API.md) (v1.7)
- Progettazione e decisioni: [docs/PROGETTAZIONE.md](../docs/PROGETTAZIONE.md)
- Deploy e variabili d'ambiente: [docs/DEPLOY.md](../docs/DEPLOY.md)
- Panoramica del progetto: [README](../README.md)

## Avvio in locale

Requisiti: Node.js 24, npm, PostgreSQL.

```sh
cp .env.example .env     # compila DATABASE_URL, JWT_SECRET, MEDIA_URL_SECRET, DEMO_EMAIL, DEMO_PASSWORD
npm ci
npm run migration:run    # lo schema cambia solo con migrazioni (synchronize è sempre disattivato)
npm run seed             # crea l'utente demo; idempotente
npm run start:dev        # http://localhost:3000/api
```

- `.env` non va mai in Git; `.env.example` contiene solo segnaposto.
- In locale lo storage è una cartella (`STORAGE_PROVIDER=local`, ignorata da Git) e l'analisi AI è disattivata (`AI_PROVIDER=disabled`) finché non si configurano le chiavi.
- Con `FRONTEND_DIST_DIR` impostata il backend serve anche il build Angular su `/`, come in produzione ([DEPLOY.md](../docs/DEPLOY.md#sviluppo-locale)).

## Script

| Comando | Uso |
|---|---|
| `npm run start:dev` | Avvio in sviluppo con ricompilazione |
| `npm run build` / `npm run start:prod` | Build e avvio della versione compilata |
| `npm run migration:run` / `migration:show` / `migration:revert` | Migrazioni sul database del `.env` |
| `npm run seed` | Utente demo da `DEMO_EMAIL` e `DEMO_PASSWORD` |
| `npm run db:check` | Connessione, TLS e migrazioni in sospeso, senza modifiche |
| `npm run ai:check` | Compatibilità di modello, formato e ZDR dai metadati pubblici, senza inviare immagini |
| `npm run ai:smoke` | Chiamate AI reali con immagini sintetiche (consuma quota) |
| `npm run *:prod` | Stessi comandi sul codice compilato, per la produzione ([DEPLOY.md](../docs/DEPLOY.md#4-migrazioni-e-utente-demo-dal-tuo-computer)) |

Le migrazioni si scrivono a mano: `migration:generate` non coincide con lo schema reale e proporrebbe modifiche distruttive ([PROGETTAZIONE.md](../docs/PROGETTAZIONE.md#database-e-storage--sviluppo-e-deploy)).

## Test e qualità

```sh
npm test              # unitari (Vitest)
npm run test:e2e      # end-to-end su PostgreSQL reale, database da .env.test
npm run lint          # oxlint
npm run typecheck     # tsc
```

- I test e2e richiedono un `.env.test` (vedi `.env.test.example`) con un database il cui nome contiene `test`: le tabelle vengono svuotate a ogni file.
- Provider AI e Supabase Storage sono sostituiti da server finti locali nei test e2e: nessuna chiamata esterna.

## Struttura

| Cartella | Contenuto |
|---|---|
| `src/auth` | Login, sessione con cookie HttpOnly e CSRF, guard JWT globale con `@Public()` |
| `src/users` | Entità utente e normalizzazione dell'email |
| `src/assets` | Upload, galleria, dettaglio, revisione, rinomina, eliminazione, export CSV, URL firmati delle immagini |
| `src/assets/image` | Validazione, EXIF, thumbnail e preview con Sharp |
| `src/ai` | Provider Groq e OpenRouter, politiche sui dati, quote, prompt e validazione della risposta |
| `src/storage` | Storage locale e Supabase, outbox delle eliminazioni con nuovi tentativi |
| `src/frontend` | Servizio del build Angular con fallback SPA, mai su `/api` |
| `src/config` | Validazione delle variabili d'ambiente e controlli di produzione |
| `src/database` | Data source, migrazioni, seed |
| `src/common` | Filtro degli errori `{ statusCode, code, message }`, rate limit, validazione |
| `src/health` | `GET /api/health` con verifica del database |
| `src/scripts` | `db:check`, `ai:check`, `ai:smoke` |
| `test/` | Test end-to-end e supporto (app di test, provider finti) |
