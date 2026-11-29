# DEPLOY — ICON

> Guida alla messa online di ICON su **Render** (un unico Web Service gratuito), con **PostgreSQL** e **Storage privato** su **Supabase** e analisi AI con **Groq**.
>
> Procedura eseguita il 29 novembre 2026: ICON è online su https://icon-o34c.onrender.com, con le verifiche del passo 6 superate. I passi riportano anche gli inconvenienti incontrati durante il deploy reale. I limiti dei piani gratuiti vanno riconfermati, perché possono cambiare. Tutti i servizi indicati si usano con piani gratuiti: nessun passo richiede un metodo di pagamento.

## Architettura online

```mermaid
flowchart LR
    B[Browser] -->|HTTPS stesso dominio| W[Render Web Service<br/>NestJS]
    W -->|"/" e rotte del client| F[Angular compilato<br/>frontend/dist/icon/browser]
    W -->|"/api" JSON, cookie di sessione| A[API NestJS]
    A -->|TLS, Session pooler| P[(Supabase PostgreSQL)]
    A -->|service_role| S[(Supabase Storage<br/>bucket privato)]
    A -->|HTTPS, ZDR| G[Groq]
```

- **Un solo servizio e un solo dominio**: NestJS serve Angular su `/` (con fallback su `index.html` per le rotte del client) e l'API su `/api`. Ogni percorso `/api/…` resta all'API, anche se non esiste (`404` JSON).
- **Sessione**: il JWT è in un cookie `__Host-icon_session` con `HttpOnly`, `Secure`, `SameSite=Strict` e `Path=/`. Il browser non lo espone al codice; il frontend tiene in memoria solo il token CSRF. Dettagli in [API.md](API.md#sessione-del-browser-cookie-e-csrf).
- Non servono CORS né un secondo servizio: niente cookie cross-site, niente URL dell'API da configurare nel frontend.
- Il browser non accede mai né al database né al bucket. Le immagini passano dall'API, che controlla URL firmati HMAC e proprietario.
- La chiave `service_role` di Supabase e quella di Groq restano solo nel servizio Render.

## Controlli automatici con `NODE_ENV=production`

L'API **rifiuta di avviarsi** se:

- `STORAGE_PROVIDER` non è `supabase`. Il filesystem di Render non è persistente: il rischio indicato nella progettazione è bloccato da codice.
- `DATABASE_SSL` non è `true` con un database remoto.
- `PUBLIC_API_URL` o `FRONTEND_ORIGIN` non usano `https`.
- Il bucket non esiste, non è accessibile con la chiave fornita o **è pubblico**. Questo controllo avviene all'avvio, con una chiamata a Supabase.
- `FRONTEND_DIST_DIR` è impostata ma non contiene `index.html` (build del frontend mancante).
- Mancano segreti obbligatori: `JWT_SECRET` e `MEDIA_URL_SECRET` (almeno 32 caratteri), le credenziali Supabase, chiave e modello dei provider AI configurati.

In produzione il cookie di sessione è sempre `Secure` con prefisso `__Host-`: il browser lo accetta solo su HTTPS.

Le migrazioni **non** partono all'avvio: si applicano in modo esplicito (passo 4).

## Procedura passo per passo

Ordine consigliato: Supabase (1–2), Groq (3), migrazioni e utente (4), Render (5), verifiche (6). Nessun passo esegue un deploy automatico.

### 0. Prerequisiti

- Il repository su GitHub con questa versione del codice.
- Account gratuiti: Render, Supabase, Groq.
- Sul tuo computer: Node 24, il repository clonato, `npm ci` eseguito in `backend/`.

### 1. Supabase: progetto e database

1. Crea un progetto (piano Free) e scegli la **regione specifica** uguale a quella del servizio Render: *Need a specific region? → Central EU (Frankfurt) eu-central-1*. Nella stessa schermata:
   - **Database password**: solo lettere e numeri, almeno 32 caratteri. Caratteri come `@ : / ? & % #` andrebbero codificati nella connection string. Salvala in un gestore di password.
   - **Enable Data API**: **disattivata**. ICON non la usa, e con le impostazioni predefinite esporrebbe le tabelle dello schema `public` (anche `users`) all'API pubblica.
   - **Enable RLS on new tables automatically**: attiva, come protezione in più. ICON si connette come proprietario delle tabelle e non è limitato dalla RLS.
   - Dopo la creazione, in *Database → Settings → SSL configuration* attiva **Enforce SSL on incoming connections**.
   - Non attivare l'add-on IPv4 dedicato, che è a pagamento: il Session Pooler (punto 2) è gratuito.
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

### 2. Supabase: bucket privato

1. In *Storage → New bucket* crea `icon-assets` con **Public bucket disattivato**. Lascia vuoti il limite di dimensione e i tipi MIME: Supabase esprime il limite in MB decimali (20 MB = 20.000.000 byte), meno dei 20 MiB accettati dall'API, e l'API salva anche anteprime WebP. I controlli di peso e formato li fa l'API.
2. Non servono policy RLS. L'API usa la chiave `service_role`, che opera lato server; il browser non riceve mai credenziali del bucket.
3. In *Project Settings → API Keys* copia:
   - `SUPABASE_URL`: `https://<ref>.supabase.co`;
   - `SUPABASE_SERVICE_ROLE_KEY`: la chiave **legacy `service_role`** (*View legacy API keys → Reveal*), non la anon. È un segreto: va solo su Render.
   - Non usare le nuove chiavi `sb_secret_…`: ICON invia la chiave anche come `Authorization: Bearer`, e Supabase sconsiglia di farlo con chiavi che non sono JWT. Le chiavi legacy saranno ritirate nei primi mesi del 2027: prima di allora serve un piccolo adeguamento del client storage. Non disattivare "JWT-based API keys".

### 3. Groq: chiave e Zero Data Retention

ICON in produzione usa **solo Groq**, senza fallback, con `AI_REQUIRE_ZDR=true` e `AI_DATA_COLLECTION=deny`.

1. In [console.groq.com](https://console.groq.com) crea una chiave API dedicata alla produzione (`GROQ_API_KEY`).
2. In *Settings → Data Controls* attiva la **Zero Data Retention**. Secondo la [documentazione di Groq](https://console.groq.com/docs/your-data), verificata il 29/11/2026:
   - per default Groq non conserva i dati delle richieste di inferenza, salvo log temporanei, fino a 30 giorni, per affidabilità e abusi;
   - la ZDR, attivabile da tutti i clienti, elimina anche questi log;
   - gli endpoint di inferenza usati da ICON (`chat/completions`) sono compatibili con la ZDR, mentre batch e fine-tuning, non usati da ICON, vengono disattivati;
   - i dati eventualmente conservati risiedono su Google Cloud negli Stati Uniti, con clausole contrattuali standard per i trasferimenti;
   - la pagina non contiene una dichiarazione esplicita sull'addestramento: il codice dichiara `training: no` sulla base delle condizioni del servizio. Va riconfermato prima di caricare materiale riservato.
3. Solo **dopo** aver attivato la ZDR, imposta su Render `GROQ_ZDR_ENABLED=true`. È una dichiarazione: il codice non può verificarla da remoto.
   - Con `false`, Groq viene escluso all'avvio (log `Provider AI groq escluso: Zero Data Retention richiesta ma non garantita`). L'analisi risponde `503`; upload, revisione ed export funzionano.
4. **Nessun fallback**: `AI_FALLBACK_PROVIDERS` è vuota.
   - L'unico modello OpenRouter gratuito valutato non ha endpoint ZDR: con `AI_REQUIRE_ZDR=true` verrebbe sempre rifiutato ([valutazione AI](AI-VALUTAZIONE.md)).
   - Un modello gratuito con `AI_DATA_COLLECTION=allow` o `AI_REQUIRE_ZDR=false` **non va usato** con fotografie riservate.
   - Un fallback con endpoint ZDR richiede un modello a pagamento: fuori dal perimetro di questo deploy.
5. Quote del piano gratuito: poche analisi al minuto (circa 2 con le immagini di ICON). Oltre la quota, le analisi vanno in pausa (`AI_SUSPENDED` con `Retry-After`) e riprendono da sole; upload e revisione non si fermano.

### 4. Migrazioni e utente demo (dal tuo computer)

Le migrazioni si applicano in modo esplicito, prima di avviare la nuova versione. Si usa il codice compilato della stessa versione che verrà pubblicata.

```bash
cd backend
npm ci && npm run build
export DATABASE_URL='<connection string>' DATABASE_SSL=true DATABASE_SSL_CA='<pem>'
npm run migration:show:prod     # cosa verrà applicato
npm run migration:run:prod      # applica
DEMO_EMAIL='demo@<dominio>' DEMO_PASSWORD='<password robusta>' npm run seed:prod
```

- Le variabili `export` valgono solo per quella finestra del terminale: chiudila alla fine. Non salvare la connection string in file del repository.
- `data-source` carica anche il `backend/.env` di **sviluppo** per le variabili non esportate: ogni variabile di produzione dimenticata verrebbe presa da lì (per esempio la password demo locale). Esporta tutte quelle usate oppure lancia i comandi da una cartella senza `.env`.
- Se tieni le variabili in un file temporaneo fuori dal repository, caricalo con la shell (`set -a; . file; set +a`) e non copiarne le righe a mano su Render: apici e virgolette fanno parte della sintassi della shell, non del valore.
- Il seed è idempotente: non modifica un utente già esistente, nemmeno la password. Per cambiarla serve un aggiornamento esplicito di `users.password_hash` con bcrypt a costo 12, nella stessa transazione e senza toccare ID e dati.
- La password demo non va scritta nel README né nei materiali pubblici.
- In produzione non usare `migration:revert` senza un backup e una verifica dell'impatto.
- Non applicare migrazioni prodotte da `migration:generate` senza revisione: eliminerebbero indici e vincoli e ricreerebbero `captured_at`, perdendo le date di scatto. Dettagli in [PROGETTAZIONE.md](PROGETTAZIONE.md#database-e-storage--sviluppo-e-deploy).

### 5. Render: Web Service unico

1. Fai *New → Blueprint* e seleziona il repository: Render legge `render.yaml` e propone il servizio `icon` (piano **Free**, region Frankfurt). Il deploy automatico è disattivato (`autoDeploy: false`).
2. Compila le variabili marcate `sync: false`:

   | Variabile | Valore |
   |---|---|
   | `PUBLIC_API_URL` | URL del servizio, es. `https://icon-xxxx.onrender.com`, senza `/` finale |
   | `FRONTEND_ORIGIN` | lo **stesso** URL |
   | `DATABASE_URL` | Session pooler (passo 1) |
   | `DATABASE_SSL_CA` | CA in PEM con `\n` (passo 1) |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | passo 2 |
   | `GROQ_API_KEY` | passo 3 |
   | `GROQ_ZDR_ENABLED` | `true` solo con ZDR attiva, altrimenti `false` (passo 3) |

   - `DATABASE_URL` va incollata **senza apici né spazi**. Errori visti nei log: `DATABASE_URL deve iniziare con postgres:// o postgresql://` (apici o testo in più) e `password authentication failed for user "postgres"` (password sbagliata).
   - L'URL `onrender.com` si conosce solo dopo la creazione, e *Deploy Blueprint* avvia subito il primo deploy. Inserisci un valore `https://` provvisorio; poi copia l'URL dalla pagina del servizio, aggiornalo in `PUBLIC_API_URL` e `FRONTEND_ORIGIN` (*Environment → Edit*) e scegli *Save, rebuild, and deploy*. Con l'URL sbagliato login e immagini non funzionano.
   - `JWT_SECRET` e `MEDIA_URL_SECRET` li genera Render. Non vanno cambiati senza motivo: cambiare `JWT_SECRET` chiude tutte le sessioni.
3. Il build, definito in `render.yaml`, esegue dalla radice del repository:
   ```bash
   cd frontend && npm ci --include=dev && npm run build
   cd ../backend && npm ci --include=dev && npm run build
   ```
   - Il frontend usa `API_BASE_URL=/api` (default, stesso dominio) e legge lo stesso `MAX_UPLOAD_BYTES` del backend (20 MB), quindi il controllo nel browser coincide con quello dell'API.
   - L'avvio è `cd backend && npm run start:prod`, con `FRONTEND_DIST_DIR=../frontend/dist/icon/browser`.
4. Avvia il deploy manuale (*Manual Deploy*). Nei log controlla:
   - `Bucket privato "icon-assets" verificato`;
   - `Provider AI in uso: groq (qwen/qwen3.8-27b)` (oppure `nessuno` se `GROQ_ZDR_ENABLED=false`);
   - nessun errore `Configurazione ambiente non valida`;
   - `Nest application successfully started`.
5. Apri l'URL del servizio: deve comparire la pagina di accesso di ICON.

### 6. Verifiche dopo il deploy (smoke test)

| Verifica | Come | Esito atteso |
|---|---|---|
| Servizio e database | `curl https://<servizio>/api/health` | `200 {"status":"ok","database":"up"}` |
| Frontend e routing | aprire `/`, `/login`, `/assets/qualcosa` e ricaricare | sempre l'app Angular; senza sessione, redirect a `/login` |
| API non intercettata | `curl -H 'Accept: text/html' https://<servizio>/api/non-esiste` | `404` JSON `NOT_FOUND`, non l'HTML |
| Header | `curl -I https://<servizio>/api/health` | nessun `X-Powered-By` |
| Cookie di sessione | login, poi DevTools → *Application → Cookies* | `__Host-icon_session` con `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`; `document.cookie` non lo mostra |
| Nessun token nello storage | DevTools → *Local/Session Storage* | nessun token; al massimo `icon.onboarding.completed` |
| Sessione dopo refresh | login, poi F5 sulla galleria e su un dettaglio | si resta nella stessa pagina, senza nuovo login |
| CSRF | in console: `fetch('/api/assets/export.csv',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})` | `403 CSRF_INVALID` |
| Logout | *Profilo → Esci dallo spazio*, poi F5 e `/assets` | il cookie sparisce; si resta su `/login` |
| Login e rate limit | 6 login errati in un minuto | 5 × `401 INVALID_CREDENTIALS`, poi `429` con `Retry-After`; IP del client reale (`TRUST_PROXY`) |
| Upload | JPEG e PNG sintetici, un file corrotto e un RAW | `201`, `422 INVALID_IMAGE`, `415 UNSUPPORTED_FORMAT`; oggetti nel bucket solo per i file validi |
| Bucket privato | aprire `https://<ref>.supabase.co/storage/v1/object/public/icon-assets/<chiave>` | errore: nessun accesso pubblico |
| Immagini | miniature e preview nel browser, poi un `thumbnailUrl` con `sig` alterato | immagini visibili; poi `403 INVALID_MEDIA_URL` |
| Originale | viewer → *Originale* | il file si apre: download autenticato dal cookie |
| AI | su un'immagine sintetica, *Analizza fotografia* | tag e descrizione, oppure il codice `AI_*` documentato |
| CSV | *Esporta* → *Scarica CSV*, aperto in Excel | colonne separate, accenti corretti |
| **Persistenza** | *Manual Deploy → Restart service*, poi galleria e thumbnail | asset, metadati e immagini invariati; la sessione resta valida (stesso `JWT_SECRET`) |
| Cold start | prima richiesta dopo 15+ minuti di inattività | risposta entro circa un minuto, nessun dato perso |

Per il collaudo usa solo immagini sintetiche o pubblicabili. Carica materiale riservato solo dopo aver confermato la ZDR di Groq (passo 3).

## Variabili d'ambiente

**Obbligatoria** significa che l'app non parte senza. ⚙ indica i valori impostati nel blueprint; 🔒 indica i segreti, da inserire solo nella dashboard di Render e mai nel repository.

### Generali e sicurezza

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `NODE_ENV` | `development` | ⚙ `production` | Attiva i controlli di produzione e il cookie `Secure` con prefisso `__Host-` |
| `PORT` | `3000` | fornita da Render | Porta HTTP |
| `PUBLIC_API_URL` | `http://localhost:3000` | **obbligatoria**, https | URL pubblico del servizio: base degli URL delle immagini e origine ammessa per login e logout |
| `FRONTEND_ORIGIN` | `http://localhost:4200` | **obbligatoria**, https | Origin ammessi (CORS, login, logout), separati da virgola. Con il servizio unico: lo stesso URL di `PUBLIC_API_URL` |
| `FRONTEND_DIST_DIR` | vuoto | ⚙ `../frontend/dist/icon/browser` | Build Angular servito da NestJS su `/`. Vuota: solo API |
| `TRUST_PROXY` | `false` | ⚙ `true` | Legge l'IP reale da `X-Forwarded-For` (un hop) |
| `JWT_SECRET` 🔒 | — | ⚙ generato | Chiave HS256, almeno 32 caratteri. Cambiarla chiude tutte le sessioni |
| `JWT_EXPIRES_IN` | `3600` | ⚙ | Durata della sessione (JWT e cookie), in secondi |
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
| `MAX_UPLOAD_BYTES` | `26214400` (25 MB) | ⚙ 20 MB | Peso massimo per file. Nel servizio unico lo legge anche il build del frontend |
| `MAX_IMAGE_PIXELS` | `100000000` | ⚙ 50 MP | Limite di pixel, calibrato sulla RAM del piano gratuito |
| `MEDIA_URL_SECRET` 🔒 | — | ⚙ generato | Chiave HMAC degli URL delle immagini, almeno 32 caratteri |
| `MEDIA_URL_TTL_SECONDS` | `900` | — | Validità minima degli URL delle immagini |

### Analisi AI

| Variabile | Default | Produzione | Descrizione |
|---|---|---|---|
| `AI_PROVIDER` | `disabled` | ⚙ `groq` | Provider primario: `groq`, `openrouter` oppure `disabled` (l'analisi risponde `503 AI_UNAVAILABLE`) |
| `AI_FALLBACK_PROVIDERS` | vuoto | ⚙ vuoto | Fallback in ordine, separati da virgola; solo se compatibili con le condizioni sui dati. In produzione nessuno (passo 3) |
| `GROQ_API_KEY` 🔒 | — | obbligatoria con groq | Chiave Groq (console.groq.com) |
| `GROQ_MODEL` | — | ⚙ `qwen/qwen3.8-27b` | Modello multimodale Groq |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | — | API ufficiale compatibile OpenAI |
| `GROQ_RESPONSE_FORMAT` | `json_schema` | — | Schema stretto (supportato da Qwen 3.8) oppure `json_object` |
| `GROQ_ZDR_ENABLED` | `false` | da compilare | `true` solo se la ZDR è attiva in Groq Console → Data Controls; con `AI_REQUIRE_ZDR=true` senza di essa Groq è escluso |
| `AI_PROVIDER_COOLDOWN_SECONDS` | `60` | — | Pausa di un provider dopo un 429 senza indicazioni o errori ripetuti |
| `AI_PROVIDER_FAILURE_THRESHOLD` | `3` | — | Errori transitori consecutivi prima della pausa |
| `AI_API_KEY` 🔒 | — | non usata | Chiave OpenRouter, solo se OpenRouter è primario o fallback |
| `AI_MODEL` | — | non usata | ID del modello OpenRouter, idem |
| `AI_BASE_URL` | `https://openrouter.ai/api/v1` | — | Endpoint compatibile OpenAI |
| `AI_RESPONSE_FORMAT` | `json_schema` | ⚙ | `json_schema` oppure `json_object`; l'output è sempre validato dal server |
| `AI_REQUIRE_ZDR` | `true` | ⚙ `true` | Solo provider o endpoint Zero Data Retention, senza ripieghi |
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
  - ore di esecuzione e minuti di build mensili limitati e **condivisi tra i servizi dello stesso workspace**: un solo servizio per ICON li consuma una volta sola, ma altri progetti nello stesso workspace li riducono (al superamento i servizi vengono sospesi, senza addebiti);
  - un progetto Render (*New → Project*) organizza i servizi ma non separa quote né piano, che restano del workspace;
  - il filesystem non è persistente, e per questo lo storage locale è bloccato in produzione.
- **Supabase Free**:
  - quote ridotte di database e storage;
  - il progetto si sospende dopo un periodo di inattività;
  - verifica il risveglio e i backup prima di affidarci dati importanti.
- **Groq Free**:
  - quote per minuto e per giorno, lette dagli header delle risposte: oltre la soglia l'analisi va in pausa da sola;
  - per restare senza costi, non aggiungere un metodo di pagamento all'account Groq né passare a un piano superiore.

## Sviluppo locale

Il flusso di sviluppo non cambia: `ng serve` su `4200` con il proxy verso `3000` (`npm start` in `frontend/`). Il cookie di sessione funziona perché il browser vede una sola origine. Per provare il servizio unico in locale:

```bash
cd frontend && npm run build
cd ../backend && npm run build
FRONTEND_DIST_DIR=../frontend/dist/icon/browser PORT=3100 \
  PUBLIC_API_URL=http://localhost:3100 FRONTEND_ORIGIN=http://localhost:3100 \
  node dist/main
```

## Rollback

- **Codice**: *Rollback* a un deploy precedente dalla dashboard di Render.
- **Sessioni**: tornando a una versione precedente alla 1.7 dell'API (token Bearer in memoria), i cookie restano ignorati e serve un nuovo login. Nessun dato si perde.
- **Schema**: le migrazioni finora aggiungono solo tabelle e colonne, quindi un rollback del codice è compatibile con lo schema più recente. Un `migration:revert` va pianificato a parte.
