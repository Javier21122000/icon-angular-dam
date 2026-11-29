# DEPLOY — ICON

> Guida alla messa online dell'API NestJS su **Render**, con **PostgreSQL** e **Storage privato** su **Supabase**.
>
> La configurazione è pronta: [`render.yaml`](../render.yaml), il provider `supabase` dello storage e i controlli di produzione. Questa guida non è ancora stata eseguita su account reali. I limiti dei piani gratuiti vanno confermati al momento del deploy, perché possono cambiare.

## Architettura online

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| F[Render Static Site<br/>Angular]
    B -->|HTTPS JSON, JWT| A[Render Web Service<br/>NestJS]
    B -->|img con URL firmato| A
    A -->|TLS, Session pooler| P[(Supabase PostgreSQL)]
    A -->|service_role| S[(Supabase Storage<br/>bucket privato)]
    A -->|HTTPS| O[OpenRouter]
```

- Il browser non accede mai né al database né al bucket.
- Le immagini passano dall'API, che controlla URL firmati HMAC e proprietario.
- La chiave `service_role` di Supabase e quella di OpenRouter restano solo nel servizio Render.

## Controlli automatici con `NODE_ENV=production`

L'API **rifiuta di avviarsi** se:

- `STORAGE_PROVIDER` non è `supabase`. Il filesystem di Render non è persistente: il rischio indicato nella progettazione è bloccato da codice.
- `DATABASE_SSL` non è `true` con un database remoto.
- `PUBLIC_API_URL` o `FRONTEND_ORIGIN` non usano `https`.
- Il bucket non esiste, non è accessibile con la chiave fornita o **è pubblico**. Questo controllo avviene all'avvio, con una chiamata a Supabase.
- Mancano segreti obbligatori: `JWT_SECRET` e `MEDIA_URL_SECRET` (almeno 32 caratteri), le credenziali Supabase, chiave e modello AI se `AI_PROVIDER=openrouter`.

Le migrazioni **non** partono all'avvio: si applicano in modo esplicito (passo 4).

## 1. Supabase: progetto e database

1. Crea un progetto e scegli la stessa area del servizio Render (es. `eu-central-1` per Frankfurt).
2. **Connection string**: in *Connect*, usa il **Session pooler**, porta `5432`, in questa forma:
   ```
   postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```
   La connessione diretta `db.<ref>.supabase.co` è solo IPv6 e i servizi Render escono in IPv4.
3. **TLS**: in *Database → SSL Configuration* scarica il certificato CA. Mettilo in `DATABASE_SSL_CA` su una riga sola, con le newline scritte come `\n`, ad esempio così:
   ```bash
   awk 'NF {printf "%s\\n", $0}' prod-ca-2021.crt
   ```
   Il certificato del server viene sempre verificato (`rejectUnauthorized: true`). Non esiste un'opzione per disattivare la verifica.
4. Verifica la connessione dal tuo computer, senza modificare nulla:
   ```bash
   cd backend
   DATABASE_URL='<connection string>' DATABASE_SSL=true DATABASE_SSL_CA='<pem>' npm run db:check
   ```
   Il risultato atteso è "Connessione riuscita · TLS attivo". Se la verifica del certificato fallisce, con il pooler serve probabilmente un'altra CA: non si risolve disattivando la verifica.

## 2. Supabase: bucket privato

1. In *Storage → New bucket* crea `icon-assets` con **Public bucket disattivato**. Facoltativo: un limite di dimensione per file pari a `MAX_UPLOAD_BYTES`.
2. Non servono policy RLS. L'API usa la chiave `service_role`, che opera lato server; il browser non riceve mai credenziali del bucket.
3. In *Project Settings → API* copia:
   - `SUPABASE_URL`: `https://<ref>.supabase.co`;
   - `SUPABASE_SERVICE_ROLE_KEY`: la chiave **service_role**, non la anon. È un segreto: va solo su Render.

## 3. OpenRouter

1. Crea una chiave dedicata alla produzione e imposta un limite di credito dalla dashboard.
2. Scegli il modello e verificane la compatibilità senza inviare immagini:
   ```bash
   AI_MODEL='<id>' AI_RESPONSE_FORMAT=json_schema AI_REQUIRE_ZDR=true npm run ai:check
   ```
3. Privacy (vedi [valutazione AI](AI-VALUTAZIONE.md)):
   - Con `AI_REQUIRE_ZDR=true` (default) le richieste vanno solo a endpoint Zero Data Retention. Se il modello non ne ha, le analisi falliscono con `AI_NO_COMPATIBLE_PROVIDER`: **il vincolo non viene mai allentato da solo**.
   - La variante gratuita `google/gemma-4-26b-a4b-it:free` **non** ha endpoint ZDR e non supporta JSON Schema. Si usa solo con `AI_RESPONSE_FORMAT=json_object` e `AI_REQUIRE_ZDR=false`. È una scelta esplicita, adatta a immagini sintetiche o pubblicabili, non a immagini riservate.
   - La variante a pagamento `google/gemma-4-26b-a4b-it` ha endpoint ZDR con JSON Schema.
   - `nvidia/nemotron-3.5-super-vl:free` (collaudo del 28/11/2026: 5 analisi su 5, 94% di correttezza) richiede `AI_DATA_COLLECTION=allow`, perché l'endpoint gratuito può usare i dati per l'addestramento, e `AI_DISABLE_REASONING=true`. Va bene per immagini sintetiche o pubblicabili, **non per fotografie riservate**.

## 4. Migrazioni e utente demo (dal tuo computer)

Le migrazioni si applicano in modo esplicito, prima di avviare la nuova versione dell'API. Si usa il codice compilato della stessa versione che verrà pubblicata.

```bash
cd backend
npm ci && npm run build
export DATABASE_URL='<connection string>' DATABASE_SSL=true DATABASE_SSL_CA='<pem>'
npm run migration:show:prod     # cosa verrà applicato
npm run migration:run:prod      # applica
DEMO_EMAIL='demo@<dominio>' DEMO_PASSWORD='<password robusta>' npm run seed:prod
```

- Il seed è idempotente: non modifica un utente già esistente, nemmeno la password.
- La password demo non va scritta nel README né nei materiali pubblici.
- In produzione non usare `migration:revert` senza un backup e una verifica dell'impatto.
- Non applicare migrazioni prodotte da `migration:generate` senza revisione: eliminerebbero indici e vincoli e ricreerebbero `captured_at`, perdendo le date di scatto. Dettagli in [PROGETTAZIONE.md](PROGETTAZIONE.md#database-e-storage--sviluppo-e-deploy).

## 5. Render: servizio API

1. Fai *New → Blueprint* e seleziona il repository: Render legge `render.yaml`. Il deploy automatico è disattivato (`autoDeploy: false`).
2. Compila le variabili marcate `sync: false`, elencate nella tabella sotto. `JWT_SECRET` e `MEDIA_URL_SECRET` li genera Render.
3. Avvia il deploy manuale. Prima di aprire il traffico, controlla nei log:
   - `Bucket privato "icon-assets" verificato`;
   - `Modello AI … compatibile` (oppure il motivo dell'incompatibilità);
   - nessun errore `Configurazione ambiente non valida`.
4. **Frontend**: Render Static Site con fallback SPA, con riscrittura `/*` → `/index.html`. Il suo URL va in `FRONTEND_ORIGIN`. La build riceve due variabili pubbliche: `API_BASE_URL` (URL dell'API con `/api`) e `MAX_UPLOAD_BYTES`, che deve essere uguale a quello del backend: con `render.yaml` è `20971520` (20 MiB). Senza questa variabile il frontend usa 25 MiB e accetterebbe file che l'API poi rifiuta. Procedura: [frontend/DEPLOY.md](../frontend/DEPLOY.md).

## 6. Verifiche dopo il deploy (smoke test)

| Verifica | Come | Esito atteso |
|---|---|---|
| Servizio e database | `curl https://<api>/api/health` | `200 {"status":"ok","database":"up"}` |
| Header | `curl -I https://<api>/api/health` | nessun `X-Powered-By` |
| CORS | richiesta con `Origin: https://<frontend>` | `Access-Control-Allow-Origin` uguale al frontend; nessuno per altri origin |
| Login e rate limit | 6 login errati in un minuto | 5 × `401 INVALID_CREDENTIALS`, poi `429` con `Retry-After`; IP del client reale (`TRUST_PROXY`) |
| Upload | JPEG e PNG sintetici, un file corrotto e un RAW | `201`, `422 INVALID_IMAGE`, `415 UNSUPPORTED_FORMAT`; oggetti visibili nel bucket solo per i file validi |
| Bucket privato | aprire `https://<ref>.supabase.co/storage/v1/object/public/icon-assets/<chiave>` | errore: nessun accesso pubblico |
| Immagini | `thumbnailUrl` nel browser, poi lo stesso URL con `sig` alterato | `200 image/webp`, poi `403 INVALID_MEDIA_URL` |
| AI | `POST /api/assets/:id/analyze` | `200` con tag, oppure il codice `AI_*` documentato |
| CSV | `GET /api/assets/export.csv` aperto in Excel | colonne separate, accenti corretti |
| **Persistenza** | *Manual Deploy → Restart service*, poi galleria e thumbnail | asset, metadati e immagini invariati |
| Cold start | prima richiesta dopo 15+ minuti di inattività | risposta entro circa un minuto, nessun dato perso |

## Variabili d'ambiente

**Obbligatoria** significa che l'app non parte senza. ⚙ indica i valori impostati nel blueprint; 🔒 indica i segreti, da inserire solo nella dashboard di Render e mai nel repository.

### Generali e sicurezza

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `NODE_ENV` | `development` | ⚙ `production` | Attiva i controlli di produzione |
| `PORT` | `3000` | fornita da Render | Porta HTTP |
| `PUBLIC_API_URL` | `http://localhost:3000` | **obbligatoria**, https | Base degli URL assoluti delle immagini |
| `FRONTEND_ORIGIN` | `http://localhost:4200` | **obbligatoria**, https | Origin CORS ammessi, separati da virgola |
| `TRUST_PROXY` | `false` | ⚙ `true` | Legge l'IP reale da `X-Forwarded-For` (un hop) |
| `JWT_SECRET` 🔒 | — | ⚙ generato | Chiave HS256, almeno 32 caratteri |
| `JWT_EXPIRES_IN` | `3600` | ⚙ | Durata del token, in secondi |
| `BCRYPT_ROUNDS` | `12` | ⚙ `12` | Costo dell'hash delle password |
| `LOGIN_RATE_LIMIT` / `LOGIN_RATE_WINDOW_SECONDS` | `5` / `60` | ⚙ | Tentativi di login per IP |
| `UPLOAD_RATE_LIMIT` / `UPLOAD_RATE_WINDOW_SECONDS` | `120` / `60` | ⚙ | Upload per utente |

### Database

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `DATABASE_URL` 🔒 | — | **obbligatoria** | Session pooler di Supabase |
| `DATABASE_SSL` | `false` | ⚙ `true`, obbligatoria | TLS con verifica del certificato |
| `DATABASE_SSL_CA` 🔒 | — | consigliata | CA di Supabase in PEM, con `\n` |

### Storage e immagini

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `STORAGE_PROVIDER` | `local` | ⚙ `supabase`, obbligatoria | `local` solo per sviluppo e test |
| `STORAGE_LOCAL_DIR` | `storage` | — | Directory dello storage locale |
| `SUPABASE_URL` | — | **obbligatoria** | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` 🔒 | — | **obbligatoria** | Chiave service_role, solo server |
| `STORAGE_BUCKET` | — | ⚙ `icon-assets` | Bucket **privato**, verificato all'avvio |
| `STORAGE_TIMEOUT_MS` | `30000` | — | Attesa massima della risposta di Supabase |
| `STORAGE_CLEANUP_INTERVAL_SECONDS` | `300` | — | Ripresa delle rimozioni di file non riuscite dopo un'eliminazione (0 = solo all'eliminazione) |
| `MAX_UPLOAD_BYTES` | `26214400` (25 MB) | ⚙ 20 MB | Peso massimo per file. Lo stesso valore va passato alla build del frontend |
| `MAX_IMAGE_PIXELS` | `100000000` | ⚙ 50 MP | Limite di pixel, calibrato sulla RAM del piano gratuito |
| `MEDIA_URL_SECRET` 🔒 | — | ⚙ generato | Chiave HMAC degli URL delle immagini, almeno 32 caratteri |
| `MEDIA_URL_TTL_SECONDS` | `900` | — | Validità minima degli URL delle immagini |

### Analisi AI

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `AI_PROVIDER` | `disabled` | ⚙ `groq` | Provider primario: `groq`, `openrouter` oppure `disabled` (l'analisi risponde `503 AI_UNAVAILABLE`) |
| `AI_FALLBACK_PROVIDERS` | vuoto | ⚙ `openrouter` | Fallback in ordine, separati da virgola; solo se compatibili con le condizioni sui dati |
| `GROQ_API_KEY` 🔒 | — | obbligatoria con groq | Chiave Groq (console.groq.com) |
| `GROQ_MODEL` | — | ⚙ `qwen/qwen3.8-27b` | Modello multimodale Groq |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | — | API ufficiale compatibile OpenAI |
| `GROQ_RESPONSE_FORMAT` | `json_schema` | — | Schema stretto (supportato da Qwen 3.8) oppure `json_object` |
| `GROQ_ZDR_ENABLED` | `false` | secondo l'account | `true` solo se la ZDR è attiva in Groq Console → Data Controls; serve con `AI_REQUIRE_ZDR=true` |
| `AI_PROVIDER_COOLDOWN_SECONDS` | `60` | — | Pausa di un provider dopo un 429 senza indicazioni o errori ripetuti |
| `AI_PROVIDER_FAILURE_THRESHOLD` | `3` | — | Errori transitori consecutivi prima della pausa |
| `AI_API_KEY` 🔒 | — | obbligatoria con openrouter | Chiave OpenRouter (primario o fallback) |
| `AI_MODEL` | — | obbligatoria con openrouter | ID del modello multimodale |
| `AI_BASE_URL` | `https://openrouter.ai/api/v1` | — | Endpoint compatibile OpenAI |
| `AI_RESPONSE_FORMAT` | `json_schema` | ⚙ | `json_schema` oppure `json_object`; l'output è sempre validato dal server |
| `AI_REQUIRE_ZDR` | `true` | ⚙ `true` | Solo endpoint Zero Data Retention, senza ripieghi |
| `AI_DATA_COLLECTION` | `deny` | ⚙ `deny` | Esclude i provider che conservano o riusano i dati |
| `AI_MAX_OUTPUT_TOKENS` | `2048` | — | Limite dei token di output, con margine per i modelli con reasoning |
| `AI_DISABLE_REASONING` | `true` | ⚙ `true` | Reasoning disattivato: OpenRouter `reasoning.enabled=false`, Groq `reasoning_effort: none` |
| `AI_TIMEOUT_MS` | `30000` | — | Timeout di ogni tentativo |
| `AI_MAX_RETRIES` / `AI_RETRY_BASE_DELAY_MS` | `1` / `1000` | — | Nuovi tentativi solo per errori transitori |
| `AI_MAX_CONCURRENCY` | `2` | ⚙ `2` | Richieste contemporanee verso il provider |
| `AI_ANALYZE_RATE_LIMIT` / `AI_ANALYZE_RATE_WINDOW_SECONDS` | `30` / `60` | — | Analisi per utente |

### Solo per script locali

| Variabile | Uso |
|---|---|
| `DEMO_EMAIL`, `DEMO_PASSWORD` 🔒, `DEMO_DISPLAY_NAME` | `npm run seed` / `seed:prod` |
| `AI_SMOKE_PAUSE_MS` | Pausa tra le chiamate di `npm run ai:smoke` |

## Piani gratuiti: limiti da tenere presenti (da riconfermare)

- **Render Free**:
  - il servizio si sospende dopo circa 15 minuti senza traffico, e il risveglio richiede tempo;
  - 512 MB di RAM: per questo i limiti di upload e di pixel sono ridotti;
  - il filesystem non è persistente, e per questo lo storage locale è bloccato in produzione.
- **Supabase Free**:
  - quote ridotte di database e storage;
  - il progetto si sospende dopo un periodo di inattività;
  - verifica il risveglio e i backup prima di affidarci dati importanti.
- **OpenRouter, modelli `:free`**:
  - rate limit stretti e capacità condivisa: durante la valutazione il modello gratuito ha risposto `429` a tutte le richieste;
  - nessuna ZDR.

## Rollback

- **Codice**: *Rollback* a un deploy precedente dalla dashboard di Render.
- **Schema**: le migrazioni finora aggiungono solo tabelle e colonne, quindi un rollback del codice è compatibile con lo schema più recente. Un `migration:revert` va pianificato a parte.
