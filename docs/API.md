# API REST — ICON

> Contratto del backend NestJS per l'integrazione del frontend. Versione 1.7 (fasi 1–5: autenticazione, upload, galleria, dettaglio, stati, analisi AI, export CSV; dalla 1.7 sessione del browser con cookie HttpOnly e protezione CSRF).
>
> Questo documento descrive il comportamento **implementato e coperto da test** in `backend/`. Ogni modifica va coordinata tra frontend e backend (regola 3 di `AGENTS.md`).

## Convenzioni

- **Base URL**: `{API}/api`, dove `{API}` in locale è `http://localhost:3000`. In produzione frontend e API sono sullo stesso dominio: Angular su `/`, API su `/api`.
- **Formato**: JSON UTF-8, salvo l'upload (`multipart/form-data`), le immagini (`image/webp`) e l'export (`text/csv`).
- **Autenticazione**: su tutte le rotte, tranne quelle *pubbliche*, con una di queste due modalità (dettagli in [Sessione](#sessione-del-browser-cookie-e-csrf)):
  - **browser**: cookie di sessione HttpOnly impostato dal login; le richieste `POST`, `PATCH` e `DELETE` richiedono anche l'header `X-CSRF-Token`;
  - **client non-browser** (script, test): header `Authorization: Bearer <jwt>`, senza CSRF.
- **Date**: ISO 8601. `createdAt` e `updatedAt` sono in UTC (`2026-11-27T18:11:17.920Z`). `capturedAt` fa eccezione (vedi [Asset](#asset)).
- **Valori mancanti**: `null`, mai stringa vuota né campo omesso. `tags` è sempre un array, eventualmente vuoto.
- **CORS**: sono ammessi solo gli origin in `FRONTEND_ORIGIN` (default `http://localhost:4200`), senza credenziali: il cookie di sessione funziona solo sulla stessa origine (in sviluppo tramite il proxy di `ng serve`).
- **Campi sconosciuti** nel body o nella query vengono rifiutati con `400 INVALID_INPUT`.

## Errori

Tutte le risposte di errore hanno la stessa forma:

```json
{ "statusCode": 422, "code": "INVALID_IMAGE", "message": "Immagine non leggibile o danneggiata." }
```

Gli errori `INVALID_INPUT` aggiungono `details: string[]` con l'elenco dei problemi di validazione.

**Il frontend decide in base a `code`, non al testo di `message`.** I messaggi sono in italiano e mostrabili all'utente, ma possono cambiare. Le risposte non contengono mai stack trace.

| Stato | `code` | Quando | Azione suggerita nella UI |
|---|---|---|---|
| 400 | `INVALID_INPUT` | Body, query o multipart non validi; nessun file nel campo `file` | Correggere l'input |
| 401 | `UNAUTHORIZED` | Token assente, non valido, scaduto, o utente non più esistente | Tornare al login |
| 401 | `INVALID_CREDENTIALS` | Login con email o password errate | Messaggio nel form, **non** logout |
| 403 | `CSRF_INVALID` | Con il cookie di sessione: `POST`/`PATCH`/`DELETE` senza `X-CSRF-Token` valido, oppure login/logout da un'origine non consentita | Ricaricare la pagina (riprende la sessione e il token) |
| 403 | `INVALID_MEDIA_URL` | URL firmato di un'immagine alterato o scaduto | Ricaricare la lista o il dettaglio per avere URL nuovi |
| 409 | `AI_ANALYSIS_IN_PROGRESS` | Un'analisi della stessa foto è già in corso (anche su `DELETE`) | Attendere, poi ricaricare il dettaglio o ripetere l'eliminazione |
| 409 | `AI_ALREADY_COMPLETED` | Analisi già completata e richiesta senza `force` | Chiedere conferma e ripetere con `{ "force": true }` |
| 404 | `ASSET_NOT_FOUND` | Asset inesistente, di un altro utente, o ID non UUID | Tornare alla galleria |
| 404 | `NOT_FOUND` | Rotta inesistente | — |
| 413 | `FILE_TOO_LARGE` | File oltre `MAX_UPLOAD_BYTES` (default 25 MB) | Errore per quel file |
| 413 | `IMAGE_TOO_LARGE` | Immagine oltre `MAX_IMAGE_PIXELS` (default 100 MP) | Errore per quel file |
| 415 | `UNSUPPORTED_FORMAT` | Non JPEG/PNG; i RAW (CR2, NEF, ARW, DNG…) hanno un messaggio dedicato | Errore per quel file |
| 422 | `INVALID_IMAGE` | JPEG/PNG corrotto, troncato o non decodificabile | Errore per quel file |
| 429 | `RATE_LIMITED` | Troppi tentativi di login o troppi upload; header `Retry-After` in secondi | Login: attendere. Upload: mettere in pausa la coda e riprovare lo stesso file (vedi sotto) |
| 500 | `INTERNAL_ERROR` | Errore imprevisto | Riprovare |
| 500 | `AI_INTERNAL_ERROR` | Errore interno durante l'analisi | Offrire Riprova |
| 502 | `AI_PROVIDER_ERROR` | Il provider AI ha risposto con un errore | Offrire Riprova |
| 502 | `AI_INVALID_RESPONSE` | L'AI ha restituito dati non conformi allo schema | Offrire Riprova |
| 503 | `AI_UNAVAILABLE` | Analisi AI non configurata sul server | Nascondere o disabilitare il pulsante di analisi |
| 503 | `AI_NO_COMPATIBLE_PROVIDER` | Nessun provider del modello rispetta i requisiti configurati (Zero Data Retention, formato JSON); il vincolo non viene allentato | Mostrare il messaggio; serve un intervento di configurazione |
| 503 | `AI_SUSPENDED` | Nessun provider AI autorizzato è disponibile ora (quote esaurite o pause). L'analisi **non è partita** e l'asset resta com'era (`aiStatus` invariato); header `Retry-After` in secondi | Non è un errore della foto: mettere in pausa le analisi per `Retry-After` secondi, poi riprovare |
| 503 | `AI_RATE_LIMITED` | Il provider AI è sovraccarico | Offrire Riprova tra poco |
| 503 | `AI_IMAGE_UNAVAILABLE` | Preview non leggibile dallo storage | Offrire Riprova |
| 504 | `AI_TIMEOUT` | Il provider AI non ha risposto in tempo | Offrire Riprova |
| 503 | `SERVICE_UNAVAILABLE` | Database o storage non disponibili | Riprovare più tardi |

## Endpoint

| Metodo | Percorso | Auth | Successo |
|---|---|---|---|
| GET | `/api/health` | pubblica | 200 |
| POST | `/api/auth/login` | pubblica | 200 |
| GET | `/api/auth/session` | JWT | 200 |
| POST | `/api/auth/logout` | pubblica | 204 |
| GET | `/api/auth/me` | JWT | 200 |
| POST | `/api/assets` | JWT | 201 |
| GET | `/api/assets` | JWT | 200 |
| GET | `/api/assets/:id` | JWT | 200 |
| PATCH | `/api/assets/:id/status` | JWT | 200 |
| PATCH | `/api/assets/:id/name` | JWT | 200 |
| DELETE | `/api/assets/:id` | JWT | 204 |
| POST | `/api/assets/:id/analyze` | JWT | 200 |
| GET | `/api/assets/export.csv` | JWT | 200 |
| POST | `/api/assets/export.csv` | JWT | 200 |
| GET | `/api/assets/:id/original` | JWT | 200 |
| GET | `/api/assets/:id/thumbnail?exp&sig` | URL firmato | 200 |
| GET | `/api/assets/:id/preview?exp&sig` | URL firmato | 200 |

### GET /api/health

È pubblica. Risponde `200 { "status": "ok", "database": "up", "timestamp": "<ISO>" }`, oppure `503 SERVICE_UNAVAILABLE` se il database non risponde.

### POST /api/auth/login

È pubblica e limitata a `LOGIN_RATE_LIMIT` tentativi per IP ogni `LOGIN_RATE_WINDOW_SECONDS` (default 5 ogni 60 s, poi blocco per una finestra).

```json
{ "email": "demo@example.com", "password": "..." }
```

L'email viene normalizzata (spazi esterni rimossi, minuscolo) prima della validazione. La password è una stringa di 1–128 caratteri.

**200**, con l'header `Set-Cookie` della sessione e `Cache-Control: no-store`:

```json
{
  "csrfToken": "<43 caratteri base64url>",
  "expiresIn": 3600,
  "user": { "id": "uuid", "email": "demo@example.com", "displayName": "Operatore demo" }
}
```

- Il JWT **non è nel body**: è solo nel cookie HttpOnly, che il codice del browser non può leggere.
- `csrfToken` va tenuto **solo in memoria** e inviato nell'header `X-CSRF-Token` di ogni `POST`, `PATCH` e `DELETE`.
- `expiresIn` è la durata della sessione in secondi (`JWT_EXPIRES_IN`).
- Non esiste un refresh token: alla scadenza le API rispondono `401 UNAUTHORIZED` e serve un nuovo login.
- Errori: `400 INVALID_INPUT`, `401 INVALID_CREDENTIALS` (identico per email inesistente e password errata), `403 CSRF_INVALID` (header `Origin` di un sito non consentito), `429 RATE_LIMITED`.

### GET /api/auth/session

Riprende la sessione dopo un refresh o all'avvio dell'app. Con un cookie valido risponde **200** con la stessa forma del login: `csrfToken` della sessione corrente, `expiresIn` con i **secondi residui** e `user`. Senza cookie, o con sessione scaduta o utente eliminato: `401 UNAUTHORIZED`. Il frontend la chiama prima del primo routing.

### POST /api/auth/logout

È pubblica e idempotente: risponde **204** e cancella il cookie (`Set-Cookie` con scadenza nel passato), anche se la sessione era già scaduta. Rifiuta con `403 CSRF_INVALID` un header `Origin` non consentito.

Il JWT è senza stato: resta crittograficamente valido fino alla scadenza, ma il browser non lo possiede più. Per questo la durata della sessione è breve (default 1 ora).

### Sessione del browser: cookie e CSRF

| Attributo | Produzione (`NODE_ENV=production`) | Sviluppo e test |
|---|---|---|
| Nome | `__Host-icon_session` | `icon_session` |
| `HttpOnly` | sì | sì |
| `Secure` | sì | no (HTTP locale) |
| `SameSite` | `Strict` | `Strict` |
| `Path` | `/` | `/` |
| `Max-Age` | `JWT_EXPIRES_IN` | `JWT_EXPIRES_IN` |

- Il prefisso `__Host-` impone al browser `Secure`, `Path=/` e nessun `Domain`: il cookie non può essere impostato né letto da sottodomini.
- Il JWT contiene il claim `csrf`. Con il cookie, ogni `POST`, `PATCH` e `DELETE` deve avere `X-CSRF-Token` uguale a quel claim (confronto a tempo costante), altrimenti **403 CSRF_INVALID**. `GET`, `HEAD` e `OPTIONS` non lo richiedono.
- Il token CSRF di un'altra sessione non vale: è legato al singolo cookie.
- Con `Authorization: Bearer` il controllo CSRF non si applica: un altro sito non può far inviare quell'header al browser. Se sono presenti sia l'header sia il cookie, vale l'header.
- Nessun token va salvato in `localStorage`, `sessionStorage` o in cookie leggibili.

### GET /api/auth/me

Risponde **200** `{ "id", "email", "displayName" }`, la stessa forma di `user` nel login. Errore: `401 UNAUTHORIZED`.

### POST /api/assets — upload

Carica **un file per richiesta**, in `multipart/form-data` nel campo **`file`**. Per l'upload multiplo il frontend invia più richieste indipendenti, con concorrenza consigliata di 2: l'esito di ciascun file non influenza gli altri.

**Validazione lato server:**
- Il tipo è riconosciuto dal contenuto del file (magic bytes), non dall'estensione né dal MIME dichiarato. Un PNG chiamato `foto.jpg` viene accettato come `image/png`.
- L'immagine viene decodificata per intero, così i file troncati o corrotti vengono rifiutati.
- EXIF assenti o illeggibili non invalidano il file.
- In caso di errore non resta nulla: nessun record e nessun file salvato.

**Avanzamento:** il 100% dei byte inviati non significa che il file è caricato. Il server deve ancora validare l'immagine e generare le varianti, il che può richiedere qualche secondo per foto grandi. Solo la risposta `201` conferma il caricamento.

**201**: un [`AssetDetail`](#asset), con `status: "PENDING_REVIEW"` e `aiStatus: "PENDING"`.

**Errori per singolo file:**
- `400 INVALID_INPUT`: nessun file o campo diverso da `file`.
- `413 FILE_TOO_LARGE` e `413 IMAGE_TOO_LARGE`.
- `415 UNSUPPORTED_FORMAT`.
- `422 INVALID_IMAGE`.
- `401`, `503`.

**Rate limit:** al massimo `UPLOAD_RATE_LIMIT` upload ogni `UPLOAD_RATE_WINDOW_SECONDS` **per utente** (default 120 al minuto), contando anche i tentativi non riusciti. La soglia è pensata per non ostacolare i lotti di foto: con concorrenza 2 e qualche secondo di elaborazione per file, un caricamento reale resta sotto i 60–100 file al minuto.

Oltre la soglia la risposta è `429 RATE_LIMITED` con `Retry-After` in secondi, restituita prima di ricevere il file. Il frontend non deve segnare il file come fallito:
1. mette in pausa la coda per `Retry-After` secondi;
2. riprova lo stesso file;
3. riprende la coda.

Esempio Angular:

```ts
const body = new FormData();
body.append('file', file, file.name);
this.http.post<AssetDetail>(`${api}/api/assets`, body, { reportProgress: true, observe: 'events' });
```

### GET /api/assets — galleria

Restituisce solo gli asset dell'utente autenticato.

| Query | Tipo | Default | Regole |
|---|---|---|---|
| `page` | intero ≥ 1 | 1 | Oltre l'ultima pagina: `items` vuoto, `total` invariato |
| `limit` | intero 1–100 | 24 | |
| `status` | `PENDING_REVIEW` \| `APPROVED` \| `REJECTED` | — | |
| `tag` | stringa ≤ 50 | — | Corrispondenza **parziale** su ciascun tag, senza distinzione maiuscole/minuscole: `tazz` trova `tazzina`. Un solo valore; spazi compattati; `%` e `_` sono letterali |
| `q` | stringa ≤ 100 | — | Ricerca parziale, senza distinzione maiuscole/minuscole, in **nome visualizzato, nome originale, tag e descrizione** (basta una corrispondenza); `%` e `_` sono letterali |

- I filtri si combinano in AND. I parametri vuoti (`?tag=`) vengono ignorati.
- L'ordinamento è stabile: `createdAt` decrescente, poi `id` decrescente.

**200**

```json
{ "items": [AssetSummary], "total": 57, "page": 1, "limit": 24 }
```

`total` conta tutti gli asset che soddisfano i filtri. Il numero di pagine è `ceil(total / limit)`.

Errore: `400 INVALID_INPUT` per valori non validi o parametri sconosciuti.

### GET /api/assets/:id — dettaglio

**200**: [`AssetDetail`](#asset).

Errore: `404 ASSET_NOT_FOUND` se l'asset non esiste, appartiene a un altro utente o l'ID non è un UUID.

### PATCH /api/assets/:id/status — revisione

```json
{ "status": "APPROVED" }
```

Accetta solo il campo `status`, con uno dei tre valori. La decisione è reversibile: si può tornare a `PENDING_REVIEW` e cambiare di nuovo.

**200**: l'[`AssetDetail`](#asset) aggiornato.

Errori:
- `400 INVALID_INPUT`: valore non valido, campo mancante o campi extra.
- `404 ASSET_NOT_FOUND`.

### PATCH /api/assets/:id/name — rinomina

```json
{ "name": "Tazzina rossa" }
```

Cambia **solo** il nome visualizzato (`displayName`). Restano invariati il nome originale (`originalName`), il file, le varianti, gli EXIF, lo stato di revisione e i dati AI.

**Regole del nome:**
- Normalizzazione Unicode (NFC) e spazi esterni rimossi; gli spazi interni multipli vengono compattati.
- Da 1 a 255 caratteri, estensione inclusa.
- Non può contenere caratteri di controllo, a capo né `\ / : * ? " < > |`, e non può iniziare con un punto.
- **L'estensione deve essere coerente con il formato reale:**
  - JPEG accetta `.jpg` o `.jpeg`, PNG accetta `.png`, in maiuscolo o minuscolo, e l'estensione viene mantenuta com'è;
  - se manca viene **aggiunta** (quella del nome originale, se compatibile, altrimenti `.jpg` o `.png`);
  - un'estensione di un altro formato immagine (es. `.png` su un JPEG, `.webp`, `.cr2`) viene rifiutata.

**200**: l'[`AssetDetail`](#asset) aggiornato.

Errori:
- `400 INVALID_INPUT`, con il motivo in `details`.
- `404 ASSET_NOT_FOUND`: asset altrui, inesistente o ID non UUID.

### DELETE /api/assets/:id — eliminazione definitiva

Elimina la foto: il record e i tre file nello storage (originale, thumbnail e preview).
- **Non va confusa con lo stato "Scartata"** (`REJECTED`), che è una decisione di revisione e conserva la foto.
- L'eliminazione è irreversibile, quindi il frontend deve chiedere conferma.

**204**, senza corpo. Dopo l'eliminazione:
- l'asset non compare più in galleria, ricerca ed export;
- il dettaglio e gli URL di thumbnail e preview già emessi rispondono `404 ASSET_NOT_FOUND`.

**Errori:**
- `404 ASSET_NOT_FOUND`: asset altrui, inesistente, già eliminato o ID non UUID.
- `409 AI_ANALYSIS_IN_PROGRESS`: è in corso un'analisi AI, e nulla viene eliminato. Un'analisi bloccata da molto tempo non impedisce l'eliminazione.

**Coerenza:**
- Il record viene eliminato insieme alla registrazione dei file da rimuovere, nella stessa transazione.
- I file vengono poi rimossi dallo storage. Se lo storage è temporaneamente non disponibile, la risposta resta `204` e i file vengono rimossi automaticamente appena possibile.
- Non restano né record senza file né file orfani definitivi.

### POST /api/assets/:id/analyze — analisi AI

Avvia o ripete l'analisi visiva e **attende l'esito**: la richiesta è sincrona e restituisce l'asset aggiornato. Il frontend la chiama per ogni file subito dopo il `201` dell'upload, e quando l'utente sceglie Riprova.

```json
{}                    // prima analisi o ripetizione dopo un errore
{ "force": true }     // ripetere un'analisi già completata (sostituisce i dati AI)
```

Il body è facoltativo e accetta solo `force` (booleano).

**200**: l'[`AssetDetail`](#asset) con `aiStatus: "COMPLETED"`, `color`, `productType`, `background`, `tags`, `description` e `aiAnalyzedAt` compilati.

**Durata:** di solito pochi secondi. Nel caso peggiore (timeout e un nuovo tentativo) può superare il minuto, quindi il frontend deve impostare un timeout HTTP di almeno 120 secondi per questa chiamata. Durante l'attesa può mostrare "Analisi in corso".

**Stati (`aiStatus`):**
- `PENDING`: non ancora analizzata.
- `PROCESSING`: analisi in corso.
- `COMPLETED`: dati salvati.
- `FAILED`: analisi non riuscita; `aiErrorCode` contiene uno dei codici `AI_*` della tabella errori.

**Regole:**
- Una sola analisi per volta per ogni foto: una richiesta concorrente riceve `409 AI_ANALYSIS_IN_PROGRESS`. Un'analisi rimasta `PROCESSING` per un tempo anomalo, per esempio dopo un riavvio del server, viene considerata interrotta e può ripartire.
- Un'analisi `COMPLETED` si ripete solo con `force: true`, altrimenti la risposta è `409 AI_ALREADY_COMPLETED`. È una protezione contro la sovrascrittura involontaria.
- **L'AI non cambia mai lo stato di revisione** (`status`): la decisione resta all'operatore.
- In caso di errore l'asset passa a `FAILED`, la foto resta disponibile e i dati AI di un'analisi precedente non vengono cancellati.
- I dati sono in italiano e minuscoli (tranne `description`). `color`, `productType`, `background` e la **tipologia di scatto** vengono aggiunti anche a `tags`, normalizzati e senza duplicati, quindi sono subito filtrabili in galleria.
- **Tipologia di scatto:** il tag vale `su modello`, `manichino`, `still life` oppure `dettaglio`, ed è assente se non determinabile. Non ha un campo dedicato nella risposta: si filtra con `?tag=still life`.
- Il server ripete automaticamente solo gli errori transitori del provider (rete, 5xx, 429, timeout). Non li ripete per risposte non valide o errori definitivi.

**Più provider:**
- Il server può usare un provider primario e dei fallback, per esempio Groq e poi OpenRouter, con lo stesso prompt, lo stesso schema e la stessa validazione. Per il frontend non cambia nulla.
- Se nessun provider autorizzato è disponibile, la risposta è `503 AI_SUSPENDED` con `Retry-After`, **prima** di toccare l'asset.
- Anche `503 AI_RATE_LIMITED` include `Retry-After` quando il provider lo indica.

**Errori:**
- `400 INVALID_INPUT`, `401`, `404 ASSET_NOT_FOUND`, `409`.
- `429 RATE_LIMITED`: limite per utente, `AI_ANALYZE_RATE_LIMIT`, default 30 al minuto.
- `503 AI_UNAVAILABLE`, oppure uno dei codici `AI_*` con stato 500, 502, 503 o 504.
- Dopo un errore `AI_*` il dettaglio dell'asset mostra `aiStatus: "FAILED"` e lo stesso `aiErrorCode`.

**Privacy:** con `AI_REQUIRE_ZDR=true` (default) OpenRouter usa solo endpoint Zero Data Retention. Se il modello non ne ha, la risposta è `503 AI_NO_COMPATIBLE_PROVIDER`, senza ripieghi. Al provider viene inviato soltanto un JPEG ridotto (lato lungo massimo 1024 px), ricavato dalla preview e senza metadati. Non vengono inviati l'originale, il nome del file, gli EXIF né l'utente. Con `AI_DATA_COLLECTION=deny` (default) OpenRouter instrada la richiesta solo verso provider che non conservano né riusano i dati.

### Esportazione CSV — GET e POST /api/assets/export.csv

Il CSV è generato dal backend in un'unica risposta: **non serve, e non va usata, la paginazione del frontend** per esportare l'archivio. Si esportano sempre e solo gli asset dell'utente autenticato, con la stessa ricerca e lo stesso ordinamento della galleria (più recenti prima).

**Parametri:**
- **`GET`:** in query string, con i filtri della galleria (`status`, `tag`, `q`) più `latest`. Non accetta `page`, `limit` né `ids`.
- **`POST`:** body JSON con gli stessi campi più `ids`. Serve per le selezioni numerose, che non entrano in un URL.

| Campo | Tipo | Regole |
|---|---|---|
| `status`, `tag`, `q` | come la galleria | Stessa logica di ricerca della galleria |
| `latest` | intero 1–10000 | Solo le ultime N caricate, dopo gli altri filtri |
| `ids` (solo POST) | array di UUID, 1–1000, senza duplicati | Solo gli asset selezionati, in AND con gli altri filtri. Gli ID inesistenti o di altri utenti vengono **omessi**, senza errore |

**Le sette modalità e come richiederle:**

| Modalità | Richiesta |
|---|---|
| Intero archivio | `GET /api/assets/export.csv` (compatibile con la versione precedente) |
| Risultati filtrati | `GET /api/assets/export.csv?tag=tazz&q=ceramica&status=APPROVED`, con gli stessi parametri della galleria |
| Fotografie selezionate | `POST /api/assets/export.csv` con `{ "ids": ["…", "…"] }` |
| Ultime N caricate | `GET /api/assets/export.csv?latest=50` |
| Solo approvate | `GET /api/assets/export.csv?status=APPROVED` |
| Solo da rivedere | `GET /api/assets/export.csv?status=PENDING_REVIEW` |
| Solo scartate | `GET /api/assets/export.csv?status=REJECTED` |

Le modalità si possono combinare, per esempio `?status=APPROVED&latest=20` oppure `{ "ids": […], "status": "APPROVED" }`. Il `POST` senza `ids` equivale al `GET` con gli stessi campi.

**200**, con questi header:

```http
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="icon-export-2026-11-27.csv"
Cache-Control: no-store
X-Export-Count: 42
```

- `X-Export-Count` indica il numero di righe esportate.
- Con `ids` può essere minore degli ID inviati, per esempio se un asset è stato eliminato. Il frontend può confrontare i due numeri e avvisare l'utente.

**Errori:**
- `401`.
- `400 INVALID_INPUT` con `details`: parametro sconosciuto, `status` non valido, `latest` fuori intervallo, `ids` vuoto, con duplicati, con UUID non validi o con più di 1000 elementi.

```csv
"Nome file";"Tag";"Descrizione";"Stato";"Nome originale"
"Maglia beige fronte.jpg";"beige, t-shirt, maniche corte";"T-shirt beige a girocollo con maniche corte.";"Approvata";"IMG_0001.jpg"
```

**Formato pensato per Excel in italiano:**
- Separatore `;`.
- BOM UTF-8, così gli accenti vengono letti correttamente.
- Righe CRLF.
- Ogni campo tra virgolette, con le virgolette interne raddoppiate: separatori e a capo restano dentro la cella.
- I tag sono uniti da `, `.
- Lo stato usa le etichette italiane: Da rivedere, Approvata, Scartata.
- Le celle che iniziano con `=`, `+`, `-`, `@`, tab o CR sono precedute da `'`, così Excel non le interpreta come formule.

Entrambe le rotte richiedono il JWT, quindi non si aprono con un semplice link: il frontend le scarica con `HttpClient` e `responseType: 'blob'` (per il `POST`: `http.post(url, body, { responseType: 'blob', observe: 'response' })`), poi crea il download. Il nome del file è in `Content-Disposition` e il numero di righe in `X-Export-Count`, entrambi esposti via CORS.

### GET /api/assets/:id/thumbnail e /preview — immagini

Non vanno costruite dal frontend: si usano **così come sono** gli URL `thumbnailUrl` e `previewUrl` presenti nelle risposte, direttamente in `<img src>`. Non richiedono l'header `Authorization`, perché sono protetti da una firma HMAC con scadenza.

- Sono URL assoluti, basati su `PUBLIC_API_URL`.
- Restano validi tra 15 e 30 minuti (`MEDIA_URL_TTL_SECONDS`, default 900).
- Nella stessa finestra di tempo l'URL è identico, quindi il browser può riusare la cache.
- La risposta è `200 image/webp` con `Cache-Control: private, max-age=<secondi residui>`.
- Se l'URL è scaduto o alterato la risposta è `403 INVALID_MEDIA_URL`. Il frontend può gestire l'evento `error` dell'`<img>` ricaricando la lista o il dettaglio.
- Se l'asset non esiste la risposta è `404 ASSET_NOT_FOUND`.

**Varianti** (WebP, sRGB, orientamento EXIF applicato, proporzioni preservate, mai ingrandite, senza metadati EXIF):
- `thumbnail`: lato lungo al massimo 400 px, per la griglia.
- `preview`: lato lungo al massimo 1600 px, per il dettaglio. Usare `object-fit: contain`.

### GET /api/assets/:id/original — file originale

Restituisce il file caricato **byte per byte**: nessuna ricompressione, EXIF inclusi. Solo per il proprietario.

- Richiede l'header `Authorization` (JWT). Gli URL firmati di thumbnail e preview non valgono qui, quindi non si apre con `<img src>` o con un semplice link: il frontend lo scarica con `http.get(url, { responseType: 'blob', observe: 'response' })`.
- `200` con `Content-Type` uguale al `mimeType` dell'asset (`image/jpeg` o `image/png`) e `Content-Length` in byte.
- `Content-Disposition: attachment; filename="<ASCII>"; filename*=UTF-8''<nome codificato>`. Il nome è il `displayName` corrente; caratteri non ASCII solo in `filename*`. L'header è esposto via CORS.
- `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`.
- `401 UNAUTHORIZED` senza JWT valido.
- `404 ASSET_NOT_FOUND` se l'ID non è un UUID, non esiste, appartiene a un altro utente, è stato eliminato o il file manca nello storage. Le risposte sono identiche, così non si rivela l'esistenza di asset altrui.

Thumbnail e preview restano invariate e si usano per la visualizzazione; l'originale serve per il download.

## Asset

`AssetSummary`, cioè un elemento della galleria:

```json
{
  "id": "8a86af7b-e972-4772-baa2-9fdabef61b39",
  "displayName": "Maglia beige fronte.jpg",
  "originalName": "maglia-beige-fronte.jpg",
  "mimeType": "image/jpeg",
  "sizeBytes": 1484786,
  "width": 2400,
  "height": 1600,
  "capturedAt": "2025-03-30T02:30:00",
  "cameraMake": "Sony",
  "cameraModel": "A7 IV",
  "status": "PENDING_REVIEW",
  "aiStatus": "PENDING",
  "aiErrorCode": null,
  "aiAnalyzedAt": null,
  "color": null,
  "productType": null,
  "background": null,
  "tags": [],
  "description": null,
  "createdAt": "2026-11-27T18:33:02.114Z",
  "updatedAt": "2026-11-27T18:33:02.114Z",
  "thumbnailUrl": "http://localhost:3000/api/assets/8a86af7b-…/thumbnail?exp=1795806000&sig=…"
}
```

`AssetDetail` è un `AssetSummary` con in più `previewUrl`, un URL firmato come `thumbnailUrl`.

| Campo | Tipo | Note |
|---|---|---|
| `displayName` | string | **Nome da mostrare** in galleria, dettaglio ed export. Al caricamento è uguale a `originalName`; si cambia con `PATCH /name` |
| `originalName` | string | Nome del file al caricamento: metadato **immutabile** (≤ 255 caratteri, senza percorso). Accenti preservati |
| `mimeType` | `image/jpeg` \| `image/png` | Rilevato dal contenuto |
| `sizeBytes` | integer | Peso dell'originale |
| `width`, `height` | integer | Pixel **come visualizzati**: per una foto verticale con orientamento EXIF ruotato, `width < height` |
| `capturedAt` | string \| null | Data di scatto EXIF (`DateTimeOriginal`, altrimenti `CreateDate`). Formato `YYYY-MM-DDTHH:mm:ss` **senza fuso orario**: è l'ora impostata sulla fotocamera e va mostrata così com'è, senza conversioni. `null` se assente o non valida. Non va confusa con `createdAt` (data di caricamento) |
| `cameraMake`, `cameraModel` | string \| null | Dagli EXIF, mai dedotti dall'immagine |
| `status` | `PENDING_REVIEW` \| `APPROVED` \| `REJECTED` | Etichette UI: Da rivedere, Approvata, Scartata. Default `PENDING_REVIEW` |
| `aiStatus` | `PENDING` \| `PROCESSING` \| `COMPLETED` \| `FAILED` | Vedi [analisi AI](#post-apiassetsidanalyze--analisi-ai) |
| `aiErrorCode` | string \| null | Codice `AI_*` dell'ultimo errore quando `aiStatus` è `FAILED`, altrimenti `null` |
| `aiAnalyzedAt` | string \| null | Fine dell'ultima analisi riuscita (ISO 8601 UTC) |
| `color` | string \| null | Colore principale visibile del prodotto, al massimo 50 caratteri |
| `productType` | string \| null | Tipo di capo o accessorio, al massimo 100 caratteri |
| `background` | string \| null | Sfondo, al massimo 100 caratteri |
| `description` | string \| null | Una o due frasi, al massimo 300 caratteri |
| `tags` | string[] | Normalizzati, senza duplicati, al massimo 20. Includono colore, tipo di prodotto, sfondo e tipologia di scatto. Vuoto finché l'AI non li produce |
| `createdAt`, `updatedAt` | string | ISO 8601 UTC |

Le chiavi di storage interne non vengono mai esposte.

## Note per il frontend

- **Sessione**: il JWT è nel cookie HttpOnly e il frontend non lo vede. All'avvio si chiama `GET /api/auth/session`; il `csrfToken` resta solo in memoria e va nell'header `X-CSRF-Token` delle modifiche. A ogni `401 UNAUTHORIZED` si torna al login. Un `401 INVALID_CREDENTIALS` è invece solo un errore del form di login.
- **Le immagini non dipendono dalla sessione**: sono semplici `<img src="…Url">` con URL firmati.
- **Galleria e filtri**: conviene riflettere `page`, `limit`, `status`, `tag` e `q` nella query string della rotta `/assets`, così tornando dal dettaglio la galleria resta com'era.
- **Header leggibili**: `Retry-After`, `Content-Disposition` e `X-Export-Count` sono esposti via CORS (`Access-Control-Expose-Headers`), quindi Angular può leggerli con `headers.get(...)` anche da un altro origin.
- **Analisi dopo l'upload**: dopo ogni `201` si chiama `POST /analyze`, rispettando la stessa concorrenza della coda. Gli esiti `AI_*` non sono errori dell'upload: la foto è salvata e si mostra Riprova. Con `503 AI_UNAVAILABLE` si smette di chiamare l'analisi per la sessione.
- **Quote AI gratuite**: le analisi possibili al minuto sono poche (con Groq circa 2). Con `503 AI_SUSPENDED` o `AI_RATE_LIMITED` le analisi in coda vanno messe in pausa per `Retry-After` secondi e poi riprese, senza ripetere subito la richiesta. Gli upload proseguono normalmente.
- **Controllo del peso nel client**: prima di inviare un file conviene verificare `file.size` rispetto al limite (25 MB per default) e mostrare subito `FILE_TOO_LARGE`. Il server risponde comunque con lo stato corretto anche quando rifiuta un upload prima di riceverlo (401, 429), ma se il file supera di molto il limite chiude la connessione: il browser vede allora un errore di rete (`status 0`), da trattare come errore del file.
- **Messaggi per file**: per ogni errore di upload si mostra `message` accanto al nome del file e si continua con la coda. Fa eccezione `429 RATE_LIMITED`, che è una pausa temporanea e non un errore del file.
