# PROGETTAZIONE — ICON

> Versione 1.0 (release del 29 novembre 2026, online su Render) · Sessione con cookie HttpOnly e CSRF · Servizio unico Angular + NestJS · AI con Groq e Zero Data Retention · Contratto API in `docs/API.md` (v1.7), deploy in `docs/DEPLOY.md`
>
> Progetto di Javier Torres. Il documento definisce l'architettura, il modello dati e le decisioni di ICON. Per ciò che è effettivamente implementato la fonte di verità sono il codice e `docs/API.md`; panoramica e demo nel [README](../README.md).
>
> Repository: `icon-angular-dam`.

---

# DESCRIZIONE

ICON è una web application desktop-first, responsive, dedicata alla gestione delle fotografie di uno shooting e-commerce.

Permette a un operatore di caricare fotografie, archiviarle, estrarre i metadati tecnici disponibili, arricchirle tramite AI visiva e revisionarle fino all'approvazione o allo scarto.

L'applicazione centralizza la gestione degli asset digitali, la ricerca e la revisione delle immagini in un unico ambiente. La versione iniziale rappresenta l'MVP di ICON.

# FUNZIONALITÀ DELL'MVP

| ID | Funzionalità | Comportamento atteso |
|---|---|---|
| R1 | Accesso | Login con email/password e utente demo; le API degli asset richiedono autenticazione. |
| R2 | Upload | Selezione o drag & drop di più JPEG/PNG; avanzamento reale e risultato per file. |
| R3 | Galleria | Griglia di thumbnail ottimizzate; clic apre dettaglio con preview più grande. |
| R4 | Metadati | Dimensioni, peso, data di scatto e fotocamera, se realmente disponibili. |
| R5 | AI | Tag automatici di colore, tipo di prodotto e sfondo; descrizione di 1–2 frasi. |
| R6 | Stati e filtri | Ogni foto può essere da rivedere, approvata o scartata; filtri per stato e tag. |
| R7 | Errori | File non validi gestiti singolarmente; gli altri upload proseguono. |
| R8 | CSV | Esportazione di nome file, tag, descrizione e stato; apribile in Excel. |

La prima versione privilegia la gestione degli asset fotografici e l'affidabilità del flusso di revisione. Registrazione pubblica, ruoli multipli, gestione dei diritti di utilizzo, portali cliente, importazione di cataloghi prodotto e servizi distribuiti potranno essere valutati nelle evoluzioni successive.

---

# STACK TECNOLOGICO

## Backend

- Node.js LTS compatibile con le versioni installate di NestJS e Angular; npm con lockfile.
- NestJS, TypeScript ed Express (adattatore HTTP).
- TypeORM, driver `pg` e PostgreSQL.
- `@nestjs/config` per la configurazione; `class-validator` e `class-transformer` per i DTO.
- `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt` per autenticazione e password.
- Multer tramite gli interceptor NestJS per l'upload multipart.
- Sharp per decodifica, dimensioni, orientamento e ridimensionamento delle immagini.
- Exifr per EXIF.
- Client HTTP con `fetch` nativo verso API compatibili OpenAI (Groq, OpenRouter), senza SDK; validazione strutturata della risposta.
- Contratto REST documentato a mano in `docs/API.md` (Swagger/OpenAPI previsto inizialmente, non adottato).
- Vitest e Supertest per test unitari e di integrazione; oxlint per il linting (default dello scaffold NestJS 12, progetto ESM).

## Frontend

- Angular e TypeScript, componenti standalone e Angular Router.
- Reactive Forms, HttpClient con eventi XHR per gli upload, RxJS per la coda.
- SCSS e componenti propri, senza librerie di componenti (Angular Material/CDK non adottati).
- Icone SVG proprie, in un unico componente (`shared/icon.ts`).
- Vitest con jsdom per i test unitari; collaudi end-to-end nel browser con `playwright-cli` e axe-core, su API reali e fixture sintetiche.

## Database e storage

- PostgreSQL locale (installazione esistente); in produzione Supabase PostgreSQL 17 tramite Session Pooler con TLS verificato.
- TypeORM migrations; schema versionato. `synchronize: false` negli ambienti persistenti.
- Storage separato dal database per originali, thumbnail e preview. In locale filesystem escluso da Git; online bucket privato persistente.
- Deploy gratuito adottato: un unico Web Service Render che serve frontend e API, Supabase PostgreSQL e Storage privato.

## Strumenti

- VS Code, Git, GitHub, Postman/Bruno, PostgreSQL client (ad esempio pgAdmin).
- Claude Code, Codex, Copilot e ChatGPT, con responsabilità separate.

Versioni adottate: Angular 22, NestJS 12, TypeORM 1, Sharp 0.35, Node.js 24; i valori esatti sono nei rispettivi `package.json`. Non sono richiesti NgRx, Redis, WebSockets o un framework 3D.

---

# ARCHITETTURA

Architettura a tre livelli con storage e servizio AI separati dal database.

```mermaid
flowchart TD
    F[Angular] -->|HTTPS REST JSON multipart| B[NestJS]
    B -->|TypeORM| P[PostgreSQL]
    B --> S[Storage privato]
    B --> A[Provider AI multimodale]
```

Angular non accede direttamente a PostgreSQL e non conserva segreti di storage o AI. NestJS si occupa di autenticazione, autorizzazione, validazione, elaborazione delle immagini, persistenza e integrazioni esterne.

I moduli principali sono `AuthModule`, `UsersModule`, `AssetsModule`, `StorageModule` e `AiModule`. I controller ricevono e validano DTO, i servizi implementano i casi d'uso, i repository accedono ai dati. Le entità TypeORM non vengono esposte direttamente.

## Struttura del repository

```text
icon-angular-dam/
  backend/
    src/
      auth/
      users/
      assets/
      storage/
      ai/
      common/
      config/
      database/
      frontend/      # servizio del build Angular in produzione
      health/
    test/            # end-to-end
  frontend/
    src/app/
      core/
      features/auth/
      features/assets/
      shared/
    qa/              # report e screenshot dei collaudi
  docs/
    PROGETTAZIONE.md, API.md, DEPLOY.md, AI-VALUTAZIONE.md
  render.yaml
  .gitignore
  AGENTS.md
  README.md
```

Entrambi i progetti mantengono script e dipendenze indipendenti; in produzione vengono compilati insieme da `render.yaml`.

---

# ENTITÀ

## USER

Rappresenta un account autorizzato a utilizzare ICON.

- `id`: UUID, PK.
- `email`: string, unique, normalizzata.
- `passwordHash`: string, mai restituita dalle API.
- `displayName`: string.
- `createdAt`: timestamp.
- `updatedAt`: timestamp.

L'utente demo viene creato con seed idempotente a partire da variabili di ambiente. Nessun endpoint di registrazione pubblica. Tutti gli utenti dell'MVP hanno lo stesso profilo operativo; ciascuno accede esclusivamente ai propri asset.

## ASSET

Rappresenta una singola fotografia valida archiviata.

| Campo | Tipo | Regola |
|---|---|---|
| `id` | UUID | PK |
| `ownerId` | UUID | FK → USER |
| `originalName` | string | Nome originale, immutabile, non usato come percorso di storage |
| `displayName` | string | Nome visualizzato, modificabile con la rinomina (estensione coerente con il formato) |
| `mimeType` | string | `image/jpeg` oppure `image/png` |
| `sizeBytes` | integer | Peso originale in byte |
| `width` | integer | Dimensione originale in pixel |
| `height` | integer | Dimensione originale in pixel |
| `capturedAt` | timestamp/null | Data EXIF reale, se presente e interpretabile |
| `cameraMake` | string/null | Marca fotocamera |
| `cameraModel` | string/null | Modello fotocamera |
| `originalKey` | string | Chiave storage generata dal backend |
| `thumbnailKey` | string | Chiave variante leggera |
| `previewKey` | string | Chiave variante di dettaglio |
| `color` | string/null | Colore visibile del prodotto, proposto dall'AI |
| `productType` | string/null | Categoria capo/accessorio, proposta dall'AI |
| `background` | string/null | Descrizione dello sfondo, proposta dall'AI |
| `tags` | text[] | Tag normalizzati, senza duplicati |
| `description` | text/null | Descrizione prodotto di 1–2 frasi |
| `status` | AssetStatus | Default `PENDING_REVIEW` |
| `aiStatus` | AiStatus | Default `PENDING` |
| `aiErrorCode` | string/null | Codice riassuntivo in caso di errore AI |
| `createdAt` | timestamp | Data di caricamento |
| `updatedAt` | timestamp | Ultima modifica |

Relazione `USER 1:N ASSET`. Indice su `ownerId`, `status` e `createdAt`; valutare indice GIN sui tag solo se necessario. PK UUID e vincoli NOT NULL per i campi tecnici essenziali.

Non è necessaria una tabella TAG separata nell'MVP: PostgreSQL consente un array di tag normalizzati, sufficiente per questa ricerca. In un prodotto più esteso, un catalogo tassonomico associato many-to-many potrebbe diventare utile.

## Stati

| Enum AssetStatus | Etichetta italiana |
|---|---|
| `PENDING_REVIEW` | Da rivedere |
| `APPROVED` | Approvata |
| `REJECTED` | Scartata |

**Scartata ≠ Eliminata.** `REJECTED` è una decisione di revisione, reversibile, e la foto resta in archivio. L'eliminazione (`DELETE`) rimuove definitivamente record e file.

La revisione è indipendente dallo stato dell'AI. Un asset valido non viene automaticamente approvato dal modello. Lo stato può essere aggiornato da un operatore autenticato; nell'MVP la decisione è reversibile per correggere errori.

| Enum AiStatus | Significato |
|---|---|
| `PENDING` | Analisi da avviare |
| `PROCESSING` | Richiesta in corso |
| `COMPLETED` | Risposta valida salvata |
| `FAILED` | Analisi non riuscita, ripetibile |

Non inventare valori EXIF. La data di upload e quella di scatto sono informazioni diverse. La marca e il modello della fotocamera non si deducono dall'aspetto dell'immagine.

---

# UPLOAD E METADATI

L'operatore seleziona più file oppure li trascina nell'area di caricamento. Angular crea una coda con avanzamento misurato in byte, stato del singolo file e riepilogo complessivo. Per semplicità ogni file viene inviato in una richiesta multipart separata, con concorrenza limitata (inizialmente 2). Non si tratta di una limitazione al caricamento multiplo nella UI.

```mermaid
flowchart TD
    D[Selezione multipla] --> V[Validazione server]
    V -->|Invalido| E[Errore singolo]
    V -->|Valido| M[Metadati e varianti]
    M --> S[Salvataggio persistente]
    S --> G[Asset in galleria]
    G --> A[Analisi AI automatica]
    A -->|OK| R[Tag e descrizione]
    A -->|Errore| T[Riprova analisi]
```

Validazioni:

- Controllo di tipo effettivo JPEG/PNG, non soltanto estensione o MIME dichiarato dal browser.
- Limite di byte e pixel configurabile in base alle risorse disponibili e alle dimensioni delle immagini comunemente gestite.
- Decodifica dell'immagine per riconoscere file non interpretabili o troncati.
- EXIF opzionali: la loro assenza non invalida il file.
- Nomi originali conservati come metadato, percorsi interni casuali e controllati dal server.
- Compensazione in caso di fallimento di una scrittura: non pubblicare record incompleti nella galleria e rimuovere eventuali file parziali creati dall'operazione.

Sharp produce una thumbnail (es. lato lungo 400 px, WebP) e una preview (es. lato lungo 1600 px, WebP), senza ingrandimenti inutili; preservare proporzioni e orientamento, usare una resa sRGB coerente. L'originale rimane inalterato. Non inserire metadati EXIF sensibili nelle varianti se non necessari.

Dopo il trasferimento, mostrare la fase di elaborazione: il 100% di upload significa che i byte sono stati trasmessi, non necessariamente che il server ha terminato il lavoro. Solo una risposta positiva conferma il caricamento.

Il sistema supporta viste diverse dello stesso prodotto, scatti di dettaglio, fotografie di abbigliamento e accessori. I formati RAW (ad esempio CR2) non sono supportati dalla versione iniziale e vengono rifiutati con un messaggio appropriato, distinto dall'errore di un JPEG o PNG corrotto.

## Evoluzione del catalogo

Un futuro modulo prodotti potrebbe consentire l'associazione di più asset fotografici a un articolo mediante identificativi come SKU/style code e color code. Il catalogo potrebbe includere stagione, categoria, nome prodotto, variante colore e altri attributi commerciali. È una possibile evoluzione del modello dati, non una dipendenza dell'MVP.

---

# INTELLIGENZA ARTIFICIALE

`AiService` riceve una variante ridotta dell'asset valido, invia una richiesta multimodale al provider configurato e valida la risposta. L'analisi parte automaticamente dopo il salvataggio; può essere rilanciata in caso di errore. Implementazione iniziale: Angular attiva l'analisi dopo l'upload, NestJS la esegue e ne persiste lo stato. Se la richiesta viene interrotta, l'asset resta disponibile e l'analisi può essere ripetuta; nessuna coda Redis obbligatoria.

Contratto di output AI da validare, anche se il provider offre JSON strutturato:

```json
{
  "color": "beige",
  "productType": "t-shirt",
  "background": "grigio neutro",
  "tags": ["beige", "t-shirt", "maniche corte"],
  "description": "T-shirt beige a girocollo con maniche corte."
}
```

L'AI deve descrivere ciò che è visibile, distinguere il capo dallo sfondo, trattare gli accessori come prodotti e non inventare materiale, marca, proprietà tecniche, licenze, SKU o altre informazioni non verificabili. Usare lingua italiana, vocabolario coerente e campo nullo quando il dato non è determinabile. Colori, prodotti e sfondo vengono inclusi anche nell'insieme dei tag normalizzati.

Il modello e il provider sono configurabili. Prima opzione: Gemma 4 multimodale tramite OpenRouter, da valutare per qualità, latenza e disponibilità. Prima dell'uso verificare le politiche di trattamento, conservazione e riutilizzo dei dati del servizio AI. Le immagini riservate vengono elaborate esclusivamente tramite servizi compatibili con le autorizzazioni e le policy di trattamento applicabili.

Usare timeout e retry limitati solo per errori transitori, rispettare i rate limit e impedire richieste concorrenti per lo stesso asset. Non sovrascrivere i dati approvati inavvertitamente. Se l'API AI risponde con errore o dati invalidi, salvare `FAILED`, mostrare un messaggio comprensibile e offrire Riprova. Non usare descrizioni inventate come fallback apparentemente reale.

## Architettura multi-provider

```mermaid
flowchart LR
    A[AssetAnalysisService] --> S[AiService<br/>orchestratore]
    S -->|primario| G[GroqProvider]
    S -->|fallback| O[OpenRouterProvider]
    S -.->|futuro| C[Cloudflare Workers AI]
    G & O --> B[OpenAiCompatibleProvider<br/>HTTP, timeout, errori]
    S --> V[validateAiOutput<br/>schema e normalizzazione comuni]
```

- **Interfaccia comune** `AiProvider`: ogni adapter traduce la stessa richiesta (prompt, immagine, schema) nel formato del proprio servizio. Validazione e normalizzazione restano condivise, quindi l'output e il contratto API non dipendono dal provider.
- **Ordine**: `AI_PROVIDER` (primario) e `AI_FALLBACK_PROVIDERS`.
- **Condizioni sui dati**: ogni provider dichiara una `DataPolicy`. Un fallback con condizioni incompatibili con `AI_REQUIRE_ZDR` o `AI_DATA_COLLECTION` viene escluso all'avvio e non viene mai usato. Per OpenRouter i vincoli sono applicati dal servizio a ogni richiesta.
- **Quote e indisponibilità** (stato in memoria, per una singola istanza):
  - Le quote di richieste e di token, lette dagli header di Groq, sono valutate separatamente. Un provider senza quota sufficiente per la richiesta stimata viene saltato **senza chiamarlo**.
  - Un 429 non viene mai ripetuto sullo stesso provider: mette il provider in pausa per `Retry-After`, o fino al ripristino della quota, e si passa al successivo.
  - Errori transitori: al massimo `AI_MAX_RETRIES` nuovi tentativi; dopo `AI_PROVIDER_FAILURE_THRESHOLD` errori consecutivi, pausa di `AI_PROVIDER_COOLDOWN_SECONDS`.
  - Timeout garantito per ogni richiesta.
- **Sospensione**: se nessun provider autorizzato è disponibile, `POST /analyze` risponde `503 AI_SUSPENDED` con `Retry-After`, senza toccare l'asset. Upload e galleria non dipendono dall'AI.
- **Tracciabilità**: per ogni risposta il log registra provider, modello effettivo, latenza, token, `finish_reason` e quote residue; mai credenziali né contenuti. L'asset salva `ai_provider` e `ai_model`, campi non esposti.
- **Estensione**: un nuovo provider (es. Cloudflare Workers AI, API compatibile OpenAI) richiede una sottoclasse di `OpenAiCompatibleProvider`, una voce nel registro (`ai-provider.registry.ts`) e le sue variabili d'ambiente.

## Implementazione (fase 4)

Il contratto completo è in [API.md](API.md), nella sezione `POST /api/assets/:id/analyze`.

- **Provider**:
  - `AiModule` chiama l'API OpenRouter compatibile OpenAI (`/chat/completions`) con `fetch` nativo, senza SDK.
  - Si configura con `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` e `AI_BASE_URL`.
  - Con `AI_PROVIDER=disabled` (default) l'endpoint risponde `503 AI_UNAVAILABLE`. Con `openrouter`, chiave e modello sono obbligatori all'avvio.
  - **Formato (`AI_RESPONSE_FORMAT`)**: `json_schema` (schema stretto) oppure `json_object` (modalità JSON semplice, con la struttura descritta nel prompt). In entrambi i casi `require_parameters: true` limita il routing agli endpoint che supportano il formato, e la validazione locale resta identica.
  - **Zero Data Retention (`AI_REQUIRE_ZDR`, default `true`)**: aggiunge `provider.zdr: true`. Se il modello non ha endpoint ZDR, OpenRouter risponde 404 e l'analisi fallisce con `AI_NO_COMPATIBLE_PROVIDER`, senza nuovi tentativi né ripieghi meno restrittivi. Il comportamento è verificato con chiamate reali.
  - **Compatibilità**: `npm run ai:check` e il log all'avvio confrontano modello, formato e ZDR con i metadati pubblici di OpenRouter.
  - **Token e reasoning**: `AI_MAX_OUTPUT_TOKENS` (default 2048) e `AI_DISABLE_REASONING` (`reasoning: { enabled: false }`), per i modelli che ragionano di default e altrimenti restituiscono output vuoti o troncati. Ogni risposta registra nel log solo modello, provider, `finish_reason`, token e latenza.
  - **Modello di collaudo scelto**: `nvidia/nemotron-3.5-super-vl:free` con JSON Schema, reasoning disattivato e `AI_DATA_COLLECTION=allow`. È una decisione esplicita del proprietario, solo per immagini sintetiche. Risultati in [AI-VALUTAZIONE.md](AI-VALUTAZIONE.md).
  - **Gemma 4 26B gratuito** (`google/gemma-4-26b-a4b-it:free`): supportato con `json_object` e `AI_REQUIRE_ZDR=false`, cioè con una scelta esplicita. Non ha endpoint ZDR e non supporta JSON Schema. Vedi [AI-VALUTAZIONE.md](AI-VALUTAZIONE.md).
  - Il modello non ha un valore predefinito: va scelto dopo la verifica di qualità, latenza, disponibilità e policy sui dati.
- **Immagine inviata**: un JPEG di massimo 1024 px ricavato dalla preview, senza metadati. Nessun originale, nome file, EXIF o dato dell'utente. `AI_DATA_COLLECTION=deny` chiede a OpenRouter di usare solo provider che non conservano né riusano i dati.
- **Tipologia di scatto**: il modello indica `su modello`, `manichino`, `still life` o `dettaglio` (oppure `null`). Il valore viene validato contro questo elenco chiuso e aggiunto ai tag; non ha una colonna dedicata.
- **Output**:
  - Si richiede un JSON Schema stretto (`AI_STRUCTURED_OUTPUT`), ma la risposta viene comunque validata in modo rigoroso.
  - La validazione controlla che ci siano esattamente i sei campi previsti, con tipi e lunghezze corretti, e che la descrizione non superi due frasi.
  - Una risposta non conforme viene rifiutata per intero (`AI_INVALID_RESPONSE`), senza completamenti né valori di ripiego.
- **Robustezza**:
  - Timeout per tentativo: `AI_TIMEOUT_MS`.
  - Retry con backoff esponenziale solo per gli errori transitori (rete, 5xx, 429, timeout): `AI_MAX_RETRIES`, default 1. Viene rispettato `Retry-After` fino a 10 s.
  - Richieste contemporanee verso il provider limitate da `AI_MAX_CONCURRENCY`.
  - Rate limit per utente sull'endpoint: `AI_ANALYZE_RATE_LIMIT`.
- **Stati e concorrenza**:
  - L'avvio è un unico UPDATE condizionato, quindi una sola analisi per volta per ogni asset.
  - Un `PROCESSING` rimasto bloccato oltre la durata massima teorica viene considerato interrotto (colonna `ai_started_at`).
  - L'esito viene salvato solo se l'analisi è ancora quella avviata.
  - Ripetere un'analisi `COMPLETED` richiede `force: true`. Lo stato di revisione non viene mai modificato dall'AI.
  - In caso di errore restano i dati AI precedenti.
  - Il modello che ha prodotto i dati viene registrato (`ai_model`, non esposto).
- **Test**: un finto server OpenRouter locale permette di verificare il flusso HTTP reale (timeout, 429, errori, output non validi, concorrenza) senza servizi esterni. Le immagini dei test sono sintetiche, generate con Sharp.

## Rinomina ed eliminazione

- **Rinomina** (`PATCH /api/assets/:id/name`): aggiorna solo `display_name`. Nome originale, chiavi di storage, file, EXIF, stato e dati AI restano invariati. Galleria, dettaglio, ricerca (`q` cerca nel nome visualizzato e in quello originale) ed export usano il nuovo nome; il CSV aggiunge la colonna "Nome originale".
- **Eliminazione** (`DELETE /api/assets/:id`), in un'unica transazione:
  - un `DELETE` condizionato al proprietario e all'assenza di un'analisi AI in corso; se l'analisi è in corso la risposta è `409` e nulla viene eliminato;
  - l'inserimento delle tre chiavi di storage nella tabella `storage_deletions` (outbox).
- **Dopo il commit**, i file vengono rimossi.
  - Se lo storage fallisce, anche solo in parte, le chiavi restano in coda.
  - `StorageCleanupService` le riprova con attesa crescente (da 1 minuto a 1 ora), all'avvio e ogni `STORAGE_CLEANUP_INTERVAL_SECONDS`.
  - Le chiamate allo storage avvengono fuori dalle transazioni.
  - Il risultato: nessun record senza file e nessun file orfano definitivo.
- **Limite noto:** non esiste un cestino né un ripristino, e l'eliminazione è definitiva.

## Esportazione CSV (fase 5)

Il CSV contiene nome file, tag, descrizione e stato degli asset dell'utente ed è generato interamente dal backend, senza paginazione lato client.
- **`GET /api/assets/export.csv`:** intero archivio senza parametri, compatibile con la versione precedente. Oppure risultati filtrati con `status`, `tag` e `q`, che coprono anche le esportazioni "solo approvate", "da rivedere" e "scartate". Con `latest=N` esporta le ultime N.
- **`POST /api/assets/export.csv`:** stessi campi nel body, più `ids` (fino a 1000 UUID validi e senza duplicati) per le fotografie selezionate. Gli ID che non appartengono all'utente vengono omessi.
- L'header `X-Export-Count` indica le righe esportate.

- Separatore `;`, BOM UTF-8 e righe CRLF, per l'apertura diretta in Excel con impostazioni italiane.
- Ogni campo tra virgolette, con le virgolette interne raddoppiate.
- Le celle che iniziano con `=`, `+`, `-`, `@`, tab o CR vengono neutralizzate con `'`.
- La rotta è autenticata: il frontend la scarica come blob.

---

# CONTROLLER ED ENDPOINT REST

Prefisso comune `/api`. Payload JSON salvo upload multipart ed export CSV. JWT in un cookie di sessione HttpOnly per il browser (con token CSRF nell'header `X-CSRF-Token` sulle modifiche), oppure nell'header `Authorization: Bearer <token>` per i client non-browser. Date in ISO 8601 e campi mancanti espressi come `null`. Il contratto è stato approvato prima del lavoro in parallelo degli agenti ed è versionato in `docs/API.md`.

**Il contratto dettagliato e implementato (fasi 1–5) è in [API.md](API.md)**, che è il riferimento per il frontend. Questa sezione ne riassume le scelte.

| Metodo | Endpoint | Descrizione | Esito atteso |
|---|---|---|---|
| GET | `/api/health` | Smoke test servizio (nessun dettaglio sensibile) | 200 |
| POST | `/api/auth/login` | `{email,password}` → `{accessToken,tokenType,expiresIn,user}` | 200 |
| GET | `/api/auth/me` | Identità dell'utente autenticato (`{id,email,displayName}`) | 200 |
| POST | `/api/assets` | Upload di un file nel campo multipart `file` | 201 |
| GET | `/api/assets` | Galleria paginata, filtrata | 200 |
| GET | `/api/assets/:id` | Dettaglio singolo asset | 200 |
| PATCH | `/api/assets/:id/status` | `{status}` | 200 |
| PATCH | `/api/assets/:id/name` | `{name}`: rinomina il nome visualizzato | 200 |
| DELETE | `/api/assets/:id` | Eliminazione definitiva di record e file | 204 |
| GET | `/api/assets/:id/original` | File originale byte per byte, solo proprietario con JWT | 200 |
| GET | `/api/assets/:id/thumbnail` | Thumbnail WebP tramite URL firmato (`exp`, `sig`) | 200 |
| GET | `/api/assets/:id/preview` | Preview WebP tramite URL firmato (`exp`, `sig`) | 200 |
| POST | `/api/assets/:id/analyze` | Avvia o riprova analisi AI | 200 |
| GET | `/api/assets/export.csv` | Export CSV dei propri asset | 200 |

La rotta export viene dichiarata in modo da non essere confusa con `:id`. Per l'upload multiplo Angular usa più richieste `POST /api/assets`, isolando gli errori.

## Contratto autenticazione (approvato)

Tutte le rotte richiedono il JWT per default; sono pubbliche soltanto `GET /api/health`, `POST /api/auth/login` e `POST /api/auth/logout`. Dalla versione 1.7 del contratto il JWT del browser viaggia solo nel cookie HttpOnly (vedi [Sessione del browser](#sessione-del-browser-release)).

`POST /api/auth/login`: l'email viene normalizzata (spazi esterni rimossi, minuscolo) prima della validazione; i campi non previsti vengono rifiutati.

```json
{ "email": "demo@example.com", "password": "..." }
```

```json
{
  "csrfToken": "<token CSRF>",
  "expiresIn": 3600,
  "user": { "id": "uuid", "email": "demo@example.com", "displayName": "Operatore demo" }
}
```

- Il JWT è impostato nel cookie di sessione (`Set-Cookie`), non nel body.
- `expiresIn`: durata della sessione in secondi (`JWT_EXPIRES_IN`, default 3600). Nessun refresh token nell'MVP: alla scadenza il frontend richiede un nuovo login.
- `400 INVALID_INPUT` per dati non validi, campi extra o JSON malformato.
- `401 INVALID_CREDENTIALS` ("Email o password non corrette."), identico per email inesistente e password errata, con tempi di risposta uniformi.
- `429 RATE_LIMITED` oltre `LOGIN_RATE_LIMIT` tentativi per IP nella finestra `LOGIN_RATE_WINDOW_SECONDS` (default 5 ogni 60 s, poi blocco per una finestra), con header `Retry-After` in secondi.

`GET /api/auth/me`: restituisce `{id,email,displayName}`, la stessa forma di `user` nel login. `401 UNAUTHORIZED` se il token manca, non è valido, è scaduto o appartiene a un utente non più esistente: il frontend torna al login.

`GET /api/auth/session` riprende la sessione dopo un refresh (stessa forma del login, con i secondi residui); `POST /api/auth/logout` cancella il cookie (204, idempotente).

### Sessione del browser (release)

Decisione presa per la release: risolvere il logout al refresh senza salvare token nel browser.

- **Cookie**: `__Host-icon_session` in produzione, con `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` e durata pari a `JWT_EXPIRES_IN`. In sviluppo `icon_session`, senza `Secure` perché su HTTP locale.
- **CSRF**: il JWT contiene un token casuale (claim `csrf`) restituito al login e da `GET /api/auth/session`. Il frontend lo tiene solo in memoria e lo invia in `X-CSRF-Token` su `POST`, `PATCH` e `DELETE`; il server lo confronta a tempo costante. Login e logout, che non hanno un token, rifiutano un header `Origin` non consentito.
- **Avvio dell'applicazione**: prima del primo routing il frontend chiama `GET /api/auth/session`. Con un cookie valido la sessione riprende; altrimenti l'app parte anonima.
- **Controlli JWT invariati**: firma HS256, scadenza, utente ricaricato a ogni richiesta, rate limit del login.
- **Client non-browser**: `Authorization: Bearer` resta accettato, senza CSRF.
- **Limite noto**: il JWT è senza stato, quindi il logout cancella il cookie ma non revoca un token già copiato altrove fino alla scadenza. Lo mitigano la durata breve e l'`HttpOnly`.
- **Stesso dominio obbligatorio**: con `SameSite=Strict` frontend e API devono stare sullo stesso sito, quindi in produzione si usa un servizio unico.

Query galleria: `page` (default 1), `limit` (default 24, massimo 100), `status`, `tag`, `q`. Ordinamento stabile: data di caricamento decrescente, ID come spareggio. I filtri si combinano con AND.

**Ricerca**, con una sola implementazione condivisa da galleria ed export:
- `tag` cerca per corrispondenza parziale su ciascun tag, senza distinzione maiuscole/minuscole: `tazz` trova `tazzina`. Usa `EXISTS (… unnest(tags) … ILIKE …)`, così non confronta l'intera lista dei tag.
- `q` cerca in nome file, tag e descrizione.
- Le query sono parametrizzate, `%` e `_` dell'utente sono letterali e il filtro per proprietario è sempre presente.
- Per volumi elevati si potrà aggiungere un indice trigram (`pg_trgm`), senza cambiare il contratto.

Risposta galleria:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "limit": 24
}
```

`AssetResponseDto` include ID, nome, tipo, dimensioni, peso, EXIF disponibili, stato, dati AI, timestamp, `thumbnailUrl` e, nel dettaglio, `previewUrl`. Non esporre i riferimenti a storage interni né credenziali.

Decisioni implementate:

- **URL delle immagini**: URL assoluti firmati con HMAC-SHA256 e scadenza (`MEDIA_URL_SECRET`, `MEDIA_URL_TTL_SECONDS`, default 15 minuti con arrotondamento per favorire la cache). Un `<img>` non può inviare l'header `Authorization`: la firma, emessa solo nelle risposte autenticate al proprietario, sostituisce il JWT per thumbnail e preview. Con lo storage remoto si potranno usare gli URL firmati del bucket, senza cambiare il contratto. L'originale si scarica solo con il JWT del proprietario (`GET /api/assets/:id/original`): byte identici, MIME registrato all'upload, nome di download uguale al nome visualizzato, `Cache-Control: no-store`; 404 uniforme per asset altrui o mancanti.
- **`capturedAt`**: ora locale della fotocamera `YYYY-MM-DDTHH:mm:ss`, senza fuso. Gli EXIF raramente indicano il fuso: convertirla in UTC significherebbe inventarlo. Nel DB è `timestamp without time zone`.
- **`width`/`height`**: dimensioni come visualizzate, cioè dopo l'orientamento EXIF.
- **Upload**: un file per richiesta; il tipo si rileva dai magic bytes; decodifica completa con Sharp (`failOn: 'truncated'`); limite di pixel verificato sull'header prima della decodifica; varianti WebP sRGB senza EXIF (thumbnail 400 px, preview 1600 px, mai ingrandite); originale salvato byte per byte. In caso di errore la compensazione rimuove i file già scritti e non crea record.
- **ID non UUID** e asset di altri utenti rispondono `404 ASSET_NOT_FOUND`, come un asset inesistente. Il filtro per proprietario è sempre nella query.

Risposta di errore prevista:

```json
{
  "statusCode": 422,
  "code": "INVALID_IMAGE",
  "message": "Immagine non leggibile o danneggiata."
}
```

Gli errori di validazione (`INVALID_INPUT`) aggiungono `details: string[]` con l'elenco dei problemi. Il frontend si basa su `code`, non sul testo di `message`.

Codici principali: `400 INVALID_INPUT`, `401 UNAUTHORIZED`, `401 INVALID_CREDENTIALS`, `404 NOT_FOUND` (rotta inesistente), `404 ASSET_NOT_FOUND`, `403 INVALID_MEDIA_URL`, `413 FILE_TOO_LARGE`, `413 IMAGE_TOO_LARGE`, `415 UNSUPPORTED_FORMAT`, `422 INVALID_IMAGE`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`, `503 SERVICE_UNAVAILABLE`. La UI mappa le condizioni in testo chiaro e azioni consentite; non mostra stack trace. L'API verifica sempre l'appartenenza della risorsa all'utente autenticato.

---

# SICUREZZA E RISERVATEZZA

- Login protetto con bcrypt, JWT di durata limitata e guard NestJS sulle API private.
- Rate limit ragionevole per login, upload e analisi; limiti di risorse e concorrenza. Il login è limitato per IP (default 5 tentativi al minuto); l'upload per utente autenticato (default 120 al minuto, soglia che non ostacola i lotti di foto e ferma gli abusi; il frontend mette in pausa la coda per `Retry-After` e riprova). Contatori in memoria, adeguati a una singola istanza. Dietro il proxy della piattaforma di deploy impostare `TRUST_PROXY=true`, altrimenti tutti i client condividerebbero l'IP del proxy.
- Validazione DTO globale con whitelist; validazione dei file anche sul server.
- CORS limitato agli origin frontend autorizzati. HTTPS online.
- Sessione frontend con cookie HttpOnly, `Secure` e `SameSite=Strict`, token CSRF solo in memoria e ripresa della sessione al refresh (scelta motivata per la release, vedi [Sessione del browser](#sessione-del-browser-release)). Nessun token in localStorage o sessionStorage.
- Configurazione server tramite variabili d'ambiente. Nessun segreto nel bundle Angular.
- Storage privato; URL firmati a scadenza breve o streaming via API autenticata dopo controllo proprietario.
- Nessun dato riservato in log, repository, materiali pubblici o fixture.
- Esportazione CSV con escaping corretto di separatori, virgolette e newline; neutralizzare celle che potrebbero essere interpretate come formule da Excel.
- Usare dati sintetici o di cui si disponga dei necessari diritti negli ambienti dimostrativi. Applicare criteri di accesso, conservazione e cancellazione appropriati agli asset gestiti.

File `.env` locale escluso da Git; `.env.example` con chiavi senza valori reali. Esempio nomi: `DATABASE_URL`, `JWT_SECRET` (almeno 32 caratteri), `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`, `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_SECONDS`, `UPLOAD_RATE_LIMIT`, `UPLOAD_RATE_WINDOW_SECONDS`, `TRUST_PROXY`, `DEMO_EMAIL`, `DEMO_PASSWORD`, `DEMO_DISPLAY_NAME`, `FRONTEND_ORIGIN`, `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET`, `MEDIA_URL_SECRET`, `MEDIA_URL_TTL_SECONDS`, `PUBLIC_API_URL`, `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`, `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_RETRY_BASE_DELAY_MS`, `AI_MAX_CONCURRENCY`, `AI_STRUCTURED_OUTPUT`, `AI_DATA_COLLECTION`, `AI_ANALYZE_RATE_LIMIT`, `AI_ANALYZE_RATE_WINDOW_SECONDS`, `MAX_UPLOAD_BYTES` (default 25 MB), `MAX_IMAGE_PIXELS` (default 100 MP), `DATABASE_SSL`, `DATABASE_SSL_CA`. Non pubblicare credenziali reali nel README.

---

# FRONTEND — UX/UI

ICON adotta un'identità visiva minimalista adatta a un gestionale creativo, ispirata alla pulizia Apple, alla tipografia fashion e ai flussi di Air/Lightroom. Le fotografie rimangono il focus. Sfondo neutro, contorni leggeri, gerarchia chiara, piccoli accenti per stato e azioni; niente 3D, animazioni pesanti o landing page e-commerce come schermata operativa.

## Schermate

- Login: form con email/password, errore chiaro, stato di caricamento.
- Galleria: intestazione compatta ICON, conteggio asset, upload sempre accessibile, filtri per tag/stato, griglia responsive, indicatori di stato e AI, nome file.
- Upload: dropzone o file picker, lista di file con barra individuale, riepilogo esiti ed errori persistenti fino alla chiusura volontaria.
- Dettaglio: immagine grande su canvas neutro (senza crop che nasconda il contenuto); pannello metadati, tag, descrizione, azioni Approva/Scarta/Da rivedere, analisi/riprova quando necessario.
- Stati trasversali: empty state, loading, errore API, sessione scaduta, conferma dell'aggiornamento.

Rotte proposte: `/login`, `/assets`, `/assets/:id`. Guard per le rotte private e interceptor per l'header CSRF sulle modifiche e la gestione dei 401; il JWT è nel cookie HttpOnly. Tornando dal dettaglio, preservare pagina/filtri della galleria se possibile.

## Componenti

- `AppShell`, `LoginForm`, `AssetGallery`, `AssetCard`, `AssetFilters`, `UploadDropzone`, `UploadQueue`, `AssetDetail`, `MetadataPanel`, `StatusBadge`, `AiStatus`, `EmptyState`, `ErrorState`.

Desktop di riferimento 1440 px, test a 1280, 1920, tablet e smartphone (~390 px). Nel mobile i pannelli si impilano e i filtri diventano facilmente accessibili. Dati leggibili anche senza distinguere i colori, focus visibile, navigazione a tastiera, pulsanti con etichette e proprietà accessibili, riduzione delle animazioni per chi la richiede.

Le thumbnail sono caricate in lazy loading e mantengono un rapporto d'aspetto coerente; `object-fit: contain` nelle viste di revisione ove necessario. La preview di dettaglio non deve rallentare il caricamento dell'intera libreria.

---

# DATABASE E STORAGE — SVILUPPO E DEPLOY

Database locale `icon_dam_db` separato dagli altri progetti. Verificare connessione tramite `/api/health` e test di integrazione prima di sviluppare feature. Le migrazioni si applicano in modo esplicito; seed idempotente dell'utente demo. In produzione la connessione usa TLS con verifica del certificato (`DATABASE_SSL=true`, eventuale CA del provider in `DATABASE_SSL_CA`). In produzione evitare reset, sincronizzazione distruttiva e migrazioni non verificate.

Le migrazioni si scrivono a mano o, se generate, si rivedono riga per riga. Il confronto automatico di TypeORM (`migration:generate`) non coincide con lo schema reale, per due scelte intenzionali:

- indici e vincoli `CHECK` (`IDX_assets_owner_created`, `IDX_assets_owner_status`, `IDX_storage_deletions_next_attempt`, `CHK_users_email_normalized`, `CHK_assets_*`) sono definiti solo nelle migrazioni, non nei decoratori delle entità;
- `assets.captured_at` è `timestamp` nel database, mentre l'entità la dichiara `varchar`: il parser `pg` in `typeorm.options.ts` restituisce il valore grezzo, così l'ora EXIF senza fuso non viene convertita.

Una migrazione generata proporrebbe quindi di eliminare quegli indici e vincoli e di ricreare `captured_at` (`DROP COLUMN` + `ADD`), con perdita delle date di scatto. Queste istruzioni non vanno mai accettate.

In locale lo storage può essere una directory fuori dalle risorse statiche pubbliche, accessibile soltanto via `StorageService`. Online si sostituisce il provider con un bucket privato persistente: `STORAGE_PROVIDER=supabase`, tramite l'API REST di Supabase Storage con la chiave `service_role`. All'avvio l'API verifica che il bucket esista e sia privato, altrimenti non parte. Le immagini restano servite dall'API con URL firmati, quindi il contratto non cambia. In produzione lo storage locale è rifiutato. Procedura completa e variabili: [DEPLOY.md](DEPLOY.md). Le immagini non sono BLOB nel database. PostgreSQL conserva i metadati e le chiavi degli oggetti.

Deploy: un unico Render Web Service gratuito, con NestJS che serve Angular compilato su `/` (fallback SPA) e l'API su `/api` sullo stesso dominio, più Supabase PostgreSQL e Storage. La scelta del servizio unico segue dal cookie `SameSite=Strict` ed evita CORS e un secondo servizio. Configurare origin, connessione DB, segreti e bucket. I piani gratuiti hanno vincoli di cold start, quote e possibili pause: verificare il risveglio, la persistenza di foto e DB dopo un riavvio, l'accesso da una sessione pulita e la capienza. L'obiettivo è mantenere l'applicazione accessibile e monitorare l'utilizzo delle risorse.

Railway è un'opzione alternativa se risulta più stabile nel testing e nei crediti gratuiti disponibili. Il rischio maggiore da evitare è dipendere dal filesystem temporaneo del backend pubblico.

---

# TESTING E ACCETTAZIONE

## Backend

- Login corretto e credenziali errate; accesso non autorizzato negato.
- Upload JPEG/PNG validi; file danneggiato; formato non supportato; byte/pixel oltre il limite.
- Metadati EXIF presenti, assenti e incompleti; data di scatto non inventata.
- Thumbnail/preview effettivamente più leggere e originale preservato.
- Persistenza DB/storage e isolamento degli asset per utente.
- Filtro stato, tag, combinazione dei due; paginazione stabile.
- Aggiornamento e inversione dello stato; valore enum invalido respinto.
- AI riuscita, risposta JSON invalida, rate limit, timeout, riprova.
- CSV con accenti e campi contenenti virgole, virgolette e newline.

## Frontend e integrazione

- Build production e typecheck senza errori.
- Upload multiplo misto: un fallimento non interrompe gli altri file.
- Progress bar reale e stato di elaborazione dopo il trasferimento.
- Galleria, filtri, dettaglio, navigazione indietro e stati persistenti dopo refresh.
- Messaggi leggibili, possibilità di recupero, interazioni da tastiera.
- Verifica manuale Chrome, Safari e almeno un browser alternativo, desktop e mobile.
- E2E Playwright per login → upload → galleria → dettaglio → filtro/stato.

## Collaudo finale

Usare fixture sintetiche o autorizzate che rappresentino fotografie reali, file pesanti, formati incompatibili e immagini danneggiate. Verificare gli esiti di ogni caricamento e la capacità del sistema di continuare a funzionare dopo un errore. Verificare separatamente il cold start online, la disponibilità del servizio AI e la persistenza dopo restart.

---

# ROADMAP E CHECKPOINT

Lo sviluppo procede per incrementi verificabili, partendo dalle fondamenta tecniche fino alla prima versione utilizzabile dell'applicazione.

| Fase | Attività | Gate prima del commit manuale |
|---|---|---|
| 0 | Repo, scaffolding, ignorati, contratto, convenzioni | Frontend/backend avviati, Git senza segreti |
| 1 | PostgreSQL, TypeORM, migrazioni, seed e auth | Login e API protetta funzionanti |
| 2 | Asset, upload, EXIF, storage locale, thumbnail | Test file validi e invalidi |
| 3 | Galleria, dettaglio, filtri e workflow; UI integrata | Flusso end-to-end senza AI |
| 4 | AI multimodale, stati, retry | Output utile, errore AI non cancella foto |
| 5 | Deploy tecnico ed esportazione CSV | Persistenza e funzionalità MVP verificate |
| 6 | QA, responsive, review Copilot | Build, test, nessun difetto bloccante |
| 7 | Documentazione e pubblicazione della prima versione | App accessibile, documentazione aggiornata, limiti noti |

Ogni fase viene integrata soltanto dopo la verifica delle funzionalità e l'analisi delle dipendenze. Le evoluzioni successive saranno valutate sulla base dell'utilità e della sostenibilità del progetto.

---

# DOCUMENTAZIONE

README: descrizione del progetto, stack, architettura, funzionalità, prerequisiti, avvio locale, migrazioni e seed, configurazione AI, deploy, scelte tecniche, limiti noti e test. Nessun segreto o asset riservato.

La documentazione tecnica in `docs/` descrive l'architettura e le decisioni significative. `docs/API.md` documenta il contratto REST effettivo. Eventuali demo, screenshot e materiali illustrativi utilizzano dati pubblicabili e non espongono credenziali.

---

# UTILIZZO AI E REGOLE GIT

Claude Code: setup NestJS, PostgreSQL, entità, migrazioni, autenticazione, servizi, upload, AI e test backend.

Codex: Angular, componenti UI, responsive, integrazione del contratto REST, upload queue, stati, feedback ed E2E.

GitHub Copilot: revisione indipendente dei diff, qualità, regressioni, analisi test e suggerimenti di correzione.

ChatGPT: coordinamento, progettazione, priorità e preparazione della spiegazione tecnica.

Javier: proprietario delle decisioni, verifica dei risultati, comprensione del codice e unico responsabile di commit e push.

Regole da riportare in `AGENTS.md` e nelle istruzioni Claude/Copilot:

1. Nessun commit, push, merge o modifica della storia Git automatica. Presentare diff e risultati dei test; attendere approvazione umana.
2. Nessun dato riservato, segreto, credenziale o asset senza diritti di pubblicazione in Git, documentazione pubblica o strumenti di terzi non autorizzati.
3. Ogni agente lavora nell'area assegnata. Non cambiare il contratto delle API senza coordinare frontend e backend.
4. Implementare una fase alla volta, con modifiche ridotte, verificabili e test pertinenti. Nessuna feature fuori perimetro senza approvazione.
5. Non dichiarare test eseguiti se non sono stati realmente eseguiti e non nascondere errori con mock non dichiarati.
6. Documentare il comportamento del codice e le decisioni tecniche in modo che il progetto rimanga comprensibile e manutenibile.

# STATO DEL PROGETTO

Aggiornato al 29 novembre 2026. Sviluppo funzionale concluso e congelato.

IMPLEMENTATO E ONLINE: requisiti R1–R8 dell'MVP e funzionalità aggiuntive (cartelle, selezione multipla, rinomina, eliminazione con outbox, export esteso, viewer degli originali, guida rapida e menu Aiuto). Contratto `docs/API.md` v1.7. Sessione con cookie HttpOnly, `Secure`, `SameSite=Strict` e CSRF. Servizio unico su Render (piano Free) con Supabase PostgreSQL e bucket privato, analisi AI con Groq e Zero Data Retention. Verifiche in produzione descritte in `docs/DEPLOY.md`.

DECISO: nome ICON, repository `icon-angular-dam`, Angular/NestJS/PostgreSQL, approccio desktop-first, migrazioni scritte a mano, Groq come unico provider in produzione senza fallback (il fallback OpenRouter resta disponibile nel codice per modelli con endpoint ZDR).

LIMITI E EVOLUZIONI: elencati nel [README](../README.md#limiti-attuali) (sessione senza revoca lato server, chiave Supabase legacy da migrare entro il 2027, un solo utente demo, piani gratuiti).
