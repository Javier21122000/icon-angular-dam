# PROGETTAZIONE — ICON

> Versione 0.4 · Contratto API delle fasi 1–3 in `docs/API.md`
>
> Progetto di Javier Torres. Il documento definisce l'architettura, il modello dati e le funzionalità previste per ICON. Il codice e la documentazione API aggiornata saranno la fonte di verità per ciò che è effettivamente implementato.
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
- SDK OpenAI-compatibile oppure client HTTP Node per OpenRouter; validazione strutturata della risposta.
- Swagger/OpenAPI per il contratto REST (senza credenziali reali).
- Vitest e Supertest per test unitari e di integrazione; oxlint per il linting (default dello scaffold NestJS 12, progetto ESM).

## Frontend

- Angular e TypeScript, componenti standalone e Angular Router.
- Reactive Forms, HttpClient con eventi XHR per gli upload, RxJS per la coda.
- SCSS e componenti Angular Material/CDK scelti in base alle necessità, senza eccessive dipendenze.
- Lucide Angular per icone coerenti.
- Playwright per i flussi end-to-end; test del framework e build production.

## Database e storage

- PostgreSQL locale (Docker Compose oppure installazione esistente).
- TypeORM migrations; schema versionato. `synchronize: false` negli ambienti persistenti.
- Storage separato dal database per originali, thumbnail e preview. In locale filesystem escluso da Git; online bucket privato persistente.
- Prima ipotesi di deploy gratuito: Render per frontend e API, Supabase PostgreSQL e Storage. Confermare limiti e disponibilità nella fase di smoke test. Railway è l'alternativa.

## Strumenti

- VS Code, Git, GitHub, Postman/Bruno, PostgreSQL client (ad esempio pgAdmin).
- Claude Code, Codex, Copilot e ChatGPT, con responsabilità separate.

Le versioni esatte saranno registrate nei rispettivi `package.json` e nel README dopo l'inizializzazione. Non sono richiesti NgRx, Redis, WebSockets o un framework 3D.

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

## Struttura proposta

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
      database/
  frontend/
    src/app/
      core/
      features/auth/
      features/assets/
      shared/
  docs/
    PROGETTAZIONE.md
  .gitignore
  AGENTS.md
  README.md
```

I dettagli delle sottocartelle saranno stabiliti in base agli scaffold ufficiali. Entrambi i progetti mantengono script e dipendenze indipendenti.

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
| `originalName` | string | Nome originale, non usato come percorso di storage |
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

---

# CONTROLLER ED ENDPOINT REST

Prefisso comune `/api`. Payload JSON salvo upload multipart ed export CSV. JWT tramite header `Authorization: Bearer <token>`. Date in ISO 8601 e campi mancanti espressi come `null`. Il contratto è da approvare prima che gli agenti lavorino in parallelo.

**Il contratto dettagliato e implementato (fasi 1–3) è in [API.md](API.md)**, che è il riferimento per il frontend. Questa sezione ne riassume le scelte.

| Metodo | Endpoint | Descrizione | Esito atteso |
|---|---|---|---|
| GET | `/api/health` | Smoke test servizio (nessun dettaglio sensibile) | 200 |
| POST | `/api/auth/login` | `{email,password}` → `{accessToken,tokenType,expiresIn,user}` | 200 |
| GET | `/api/auth/me` | Identità dell'utente autenticato (`{id,email,displayName}`) | 200 |
| POST | `/api/assets` | Upload di un file nel campo multipart `file` | 201 |
| GET | `/api/assets` | Galleria paginata, filtrata | 200 |
| GET | `/api/assets/:id` | Dettaglio singolo asset | 200 |
| PATCH | `/api/assets/:id/status` | `{status}` | 200 |
| GET | `/api/assets/:id/thumbnail` | Thumbnail WebP tramite URL firmato (`exp`, `sig`) | 200 |
| GET | `/api/assets/:id/preview` | Preview WebP tramite URL firmato (`exp`, `sig`) | 200 |
| POST | `/api/assets/:id/analyze` | Avvia o riprova analisi AI | 200 |
| GET | `/api/assets/export.csv` | Export CSV dei propri asset | 200 |

La rotta export viene dichiarata in modo da non essere confusa con `:id`. Per l'upload multiplo Angular usa più richieste `POST /api/assets`, isolando gli errori.

## Contratto autenticazione (approvato)

Tutte le rotte richiedono il JWT per default; sono pubbliche soltanto `GET /api/health` e `POST /api/auth/login`.

`POST /api/auth/login`: l'email viene normalizzata (spazi esterni rimossi, minuscolo) prima della validazione; i campi non previsti vengono rifiutati.

```json
{ "email": "demo@example.com", "password": "..." }
```

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 3600,
  "user": { "id": "uuid", "email": "demo@example.com", "displayName": "Operatore demo" }
}
```

- `expiresIn`: durata del token in secondi (`JWT_EXPIRES_IN`, default 3600). Nessun refresh token nell'MVP: alla scadenza il frontend richiede un nuovo login.
- `400 INVALID_INPUT` per dati non validi, campi extra o JSON malformato.
- `401 INVALID_CREDENTIALS` ("Email o password non corrette."), identico per email inesistente e password errata, con tempi di risposta uniformi.
- `429 RATE_LIMITED` oltre `LOGIN_RATE_LIMIT` tentativi per IP nella finestra `LOGIN_RATE_WINDOW_SECONDS` (default 5 ogni 60 s, poi blocco per una finestra), con header `Retry-After` in secondi.

`GET /api/auth/me`: restituisce `{id,email,displayName}`, la stessa forma di `user` nel login. `401 UNAUTHORIZED` se il token manca, non è valido, è scaduto o appartiene a un utente non più esistente: il frontend torna al login.

Query galleria: `page` (default 1), `limit` (default 24, massimo 100), `status`, `tag`, opzionale `q` per il nome del file. Ordinamento stabile: data di caricamento decrescente, ID come spareggio. I filtri si combinano con AND. Tag confrontati in forma normalizzata.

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

- **URL delle immagini**: URL assoluti firmati con HMAC-SHA256 e scadenza (`MEDIA_URL_SECRET`, `MEDIA_URL_TTL_SECONDS`, default 15 minuti con arrotondamento per favorire la cache). Un `<img>` non può inviare l'header `Authorization`: la firma, emessa solo nelle risposte autenticate al proprietario, sostituisce il JWT per thumbnail e preview. Con lo storage remoto si potranno usare gli URL firmati del bucket, senza cambiare il contratto. L'originale non è esposto nell'MVP.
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
- Sessione frontend gestita con token in memoria e nuova autenticazione a scadenza/refresh, salvo scelta motivata di cookie HttpOnly con protezioni CSRF appropriate.
- Configurazione server tramite variabili d'ambiente. Nessun segreto nel bundle Angular.
- Storage privato; URL firmati a scadenza breve o streaming via API autenticata dopo controllo proprietario.
- Nessun dato riservato in log, repository, materiali pubblici o fixture.
- Esportazione CSV con escaping corretto di separatori, virgolette e newline; neutralizzare celle che potrebbero essere interpretate come formule da Excel.
- Usare dati sintetici o di cui si disponga dei necessari diritti negli ambienti dimostrativi. Applicare criteri di accesso, conservazione e cancellazione appropriati agli asset gestiti.

File `.env` locale escluso da Git; `.env.example` con chiavi senza valori reali. Esempio nomi: `DATABASE_URL`, `JWT_SECRET` (almeno 32 caratteri), `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`, `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_SECONDS`, `UPLOAD_RATE_LIMIT`, `UPLOAD_RATE_WINDOW_SECONDS`, `TRUST_PROXY`, `DEMO_EMAIL`, `DEMO_PASSWORD`, `DEMO_DISPLAY_NAME`, `FRONTEND_ORIGIN`, `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET`, `MEDIA_URL_SECRET`, `MEDIA_URL_TTL_SECONDS`, `PUBLIC_API_URL`, `AI_API_KEY`, `AI_MODEL`, `MAX_UPLOAD_BYTES` (default 25 MB), `MAX_IMAGE_PIXELS` (default 100 MP), `DATABASE_SSL`, `DATABASE_SSL_CA`. Non pubblicare credenziali reali nel README.

---

# FRONTEND — UX/UI

ICON adotta un'identità visiva minimalista adatta a un gestionale creativo, ispirata alla pulizia Apple, alla tipografia fashion e ai flussi di Air/Lightroom. Le fotografie rimangono il focus. Sfondo neutro, contorni leggeri, gerarchia chiara, piccoli accenti per stato e azioni; niente 3D, animazioni pesanti o landing page e-commerce come schermata operativa.

## Schermate

- Login: form con email/password, errore chiaro, stato di caricamento.
- Galleria: intestazione compatta ICON, conteggio asset, upload sempre accessibile, filtri per tag/stato, griglia responsive, indicatori di stato e AI, nome file.
- Upload: dropzone o file picker, lista di file con barra individuale, riepilogo esiti ed errori persistenti fino alla chiusura volontaria.
- Dettaglio: immagine grande su canvas neutro (senza crop che nasconda il contenuto); pannello metadati, tag, descrizione, azioni Approva/Scarta/Da rivedere, analisi/riprova quando necessario.
- Stati trasversali: empty state, loading, errore API, sessione scaduta, conferma dell'aggiornamento.

Rotte proposte: `/login`, `/assets`, `/assets/:id`. Guard per le rotte private e interceptor per aggiunta del JWT e gestione 401. Tornando dal dettaglio, preservare pagina/filtri della galleria se possibile.

## Componenti

- `AppShell`, `LoginForm`, `AssetGallery`, `AssetCard`, `AssetFilters`, `UploadDropzone`, `UploadQueue`, `AssetDetail`, `MetadataPanel`, `StatusBadge`, `AiStatus`, `EmptyState`, `ErrorState`.

Desktop di riferimento 1440 px, test a 1280, 1920, tablet e smartphone (~390 px). Nel mobile i pannelli si impilano e i filtri diventano facilmente accessibili. Dati leggibili anche senza distinguere i colori, focus visibile, navigazione a tastiera, pulsanti con etichette e proprietà accessibili, riduzione delle animazioni per chi la richiede.

Le thumbnail sono caricate in lazy loading e mantengono un rapporto d'aspetto coerente; `object-fit: contain` nelle viste di revisione ove necessario. La preview di dettaglio non deve rallentare il caricamento dell'intera libreria.

---

# DATABASE E STORAGE — SVILUPPO E DEPLOY

Database locale `icon_dam_db` separato dagli altri progetti. Verificare connessione tramite `/api/health` e test di integrazione prima di sviluppare feature. Le migrazioni si applicano in modo esplicito; seed idempotente dell'utente demo. In produzione la connessione usa TLS con verifica del certificato (`DATABASE_SSL=true`, eventuale CA del provider in `DATABASE_SSL_CA`). In produzione evitare reset, sincronizzazione distruttiva e migrazioni non verificate.

In locale lo storage può essere una directory fuori dalle risorse statiche pubbliche, accessibile soltanto via `StorageService`. Online si sostituisce il provider con un bucket privato persistente. Le immagini non sono BLOB nel database. PostgreSQL conserva i metadati e le chiavi degli oggetti.

Deploy previsto: Render Static Site per Angular (fallback SPA), Render Web Service per NestJS, Supabase PostgreSQL e Storage. Configurare origin, connessione DB, segreti e bucket. I piani gratuiti hanno vincoli di cold start, quote e possibili pause: verificare il risveglio, la persistenza di foto e DB dopo un riavvio, l'accesso da una sessione pulita e la capienza. L'obiettivo è mantenere l'applicazione accessibile e monitorare l'utilizzo delle risorse.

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

La documentazione tecnica in `docs/` descrive l'architettura e le decisioni significative. Swagger documenta il contratto REST effettivo. Eventuali demo, screenshot e materiali illustrativi utilizzano dati pubblicabili e non espongono credenziali.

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

DECISO: nome ICON, repository `icon-angular-dam`, Angular/NestJS/PostgreSQL, approccio desktop-first, scope e architettura iniziale, contratto di autenticazione (`/api/auth/login`, `/api/auth/me`) e formato degli errori, test backend con Vitest. Contratto asset (upload, galleria, dettaglio, stati, URL firmati delle immagini) documentato in `docs/API.md`, in attesa di approvazione.

DA IMPLEMENTARE: tutte le funzionalità e i test della roadmap. Nessun gate di implementazione è dichiarato superato in questo documento.

DA CONFERMARE: versione definitiva delle dipendenze, modello e provider AI, configurazione di storage e deploy, priorità delle evoluzioni successive.
