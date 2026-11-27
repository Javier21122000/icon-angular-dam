# API REST — ICON

> Contratto del backend NestJS per l'integrazione del frontend. Versione 1.0 (fasi 1–3: autenticazione, upload, galleria, dettaglio, stati).
>
> Questo documento descrive il comportamento **implementato e coperto da test** in `backend/`. Ogni modifica va coordinata tra frontend e backend (regola 3 di `AGENTS.md`). L'analisi AI (fase 4) e l'export CSV (fase 5) non sono ancora disponibili.

## Convenzioni

- **Base URL**: `{API}/api`, dove `{API}` in locale è `http://localhost:3000`.
- **Formato**: JSON UTF-8, salvo l'upload (`multipart/form-data`) e le immagini (`image/webp`).
- **Autenticazione**: header `Authorization: Bearer <accessToken>` su tutte le rotte, tranne quelle indicate come *pubbliche*.
- **Date**: ISO 8601. `createdAt` e `updatedAt` sono in UTC (`2026-11-27T18:11:17.920Z`). `capturedAt` fa eccezione (vedi [Asset](#asset)).
- **Valori mancanti**: `null`, mai stringa vuota né campo omesso. `tags` è sempre un array, eventualmente vuoto.
- **CORS**: sono ammessi solo gli origin in `FRONTEND_ORIGIN` (default `http://localhost:4200`).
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
| 403 | `INVALID_MEDIA_URL` | URL firmato di un'immagine alterato o scaduto | Ricaricare la lista o il dettaglio per avere URL nuovi |
| 404 | `ASSET_NOT_FOUND` | Asset inesistente, di un altro utente, o ID non UUID | Tornare alla galleria |
| 404 | `NOT_FOUND` | Rotta inesistente | — |
| 413 | `FILE_TOO_LARGE` | File oltre `MAX_UPLOAD_BYTES` (default 25 MB) | Errore per quel file |
| 413 | `IMAGE_TOO_LARGE` | Immagine oltre `MAX_IMAGE_PIXELS` (default 100 MP) | Errore per quel file |
| 415 | `UNSUPPORTED_FORMAT` | Non JPEG/PNG; i RAW (CR2, NEF, ARW, DNG…) hanno un messaggio dedicato | Errore per quel file |
| 422 | `INVALID_IMAGE` | JPEG/PNG corrotto, troncato o non decodificabile | Errore per quel file |
| 429 | `RATE_LIMITED` | Troppi tentativi di login o troppi upload; header `Retry-After` in secondi | Login: attendere. Upload: mettere in pausa la coda e riprovare lo stesso file (vedi sotto) |
| 500 | `INTERNAL_ERROR` | Errore imprevisto | Riprovare |
| 503 | `SERVICE_UNAVAILABLE` | Database o storage non disponibili | Riprovare più tardi |

## Endpoint

| Metodo | Percorso | Auth | Successo |
|---|---|---|---|
| GET | `/api/health` | pubblica | 200 |
| POST | `/api/auth/login` | pubblica | 200 |
| GET | `/api/auth/me` | JWT | 200 |
| POST | `/api/assets` | JWT | 201 |
| GET | `/api/assets` | JWT | 200 |
| GET | `/api/assets/:id` | JWT | 200 |
| PATCH | `/api/assets/:id/status` | JWT | 200 |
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

**200**

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 3600,
  "user": { "id": "uuid", "email": "demo@example.com", "displayName": "Operatore demo" }
}
```

- `expiresIn` è la durata del token in secondi.
- Non esiste un refresh token: alla scadenza le API rispondono `401 UNAUTHORIZED` e serve un nuovo login.
- Errori: `400 INVALID_INPUT`, `401 INVALID_CREDENTIALS` (identico per email inesistente e password errata), `429 RATE_LIMITED`.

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
| `tag` | stringa ≤ 50 | — | Un solo tag; confronto esatto sulla forma normalizzata (minuscolo, spazi compattati) |
| `q` | stringa ≤ 100 | — | Ricerca parziale nel nome del file, senza distinzione maiuscole/minuscole; `%` e `_` sono caratteri letterali |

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

L'originale viene conservato byte per byte e non è esposto da nessuna API nell'MVP.

## Asset

`AssetSummary`, cioè un elemento della galleria:

```json
{
  "id": "8a86af7b-e972-4772-baa2-9fdabef61b39",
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
| `originalName` | string | Nome del file del client, solo come metadato (≤ 255 caratteri, senza percorso). Accenti preservati |
| `mimeType` | `image/jpeg` \| `image/png` | Rilevato dal contenuto |
| `sizeBytes` | integer | Peso dell'originale |
| `width`, `height` | integer | Pixel **come visualizzati**: per una foto verticale con orientamento EXIF ruotato, `width < height` |
| `capturedAt` | string \| null | Data di scatto EXIF (`DateTimeOriginal`, altrimenti `CreateDate`). Formato `YYYY-MM-DDTHH:mm:ss` **senza fuso orario**: è l'ora impostata sulla fotocamera e va mostrata così com'è, senza conversioni. `null` se assente o non valida. Non va confusa con `createdAt` (data di caricamento) |
| `cameraMake`, `cameraModel` | string \| null | Dagli EXIF, mai dedotti dall'immagine |
| `status` | `PENDING_REVIEW` \| `APPROVED` \| `REJECTED` | Etichette UI: Da rivedere, Approvata, Scartata. Default `PENDING_REVIEW` |
| `aiStatus` | `PENDING` \| `PROCESSING` \| `COMPLETED` \| `FAILED` | Fino alla fase 4 resta `PENDING` |
| `aiErrorCode` | string \| null | Codice in caso di `FAILED` (fase 4) |
| `color`, `productType`, `background`, `description` | string \| null | Dati AI (fase 4); `null` finché non disponibili |
| `tags` | string[] | Normalizzati e senza duplicati; vuoto finché l'AI non li produce |
| `createdAt`, `updatedAt` | string | ISO 8601 UTC |

Le chiavi di storage interne non vengono mai esposte.

## Note per il frontend

- **Il JWT va tenuto in memoria**, secondo la progettazione. A ogni `401 UNAUTHORIZED` si torna al login. Un `401 INVALID_CREDENTIALS` è invece solo un errore del form di login.
- **Le immagini non passano dall'interceptor JWT**: sono semplici `<img src="…Url">`.
- **Galleria e filtri**: conviene riflettere `page`, `limit`, `status`, `tag` e `q` nella query string della rotta `/assets`, così tornando dal dettaglio la galleria resta com'era.
- **Messaggi per file**: per ogni errore di upload si mostra `message` accanto al nome del file e si continua con la coda. Fa eccezione `429 RATE_LIMITED`, che è una pausa temporanea e non un errore del file.
