# ICON — frontend

Fondamenta Angular 22.3, TypeScript 6, SCSS, routing lazy e componenti standalone.
Richiede Node ^22.22.3 oppure ^24.15.0 (o >=26). Dipendenze e lockfile indipendenti dal backend.

## Avvio

```sh
cd frontend
npm ci
npm start
```

Aprire http://localhost:4200: `/assets` è protetta dalla guard e senza sessione
porta a `/login`. `/health` resta pubblica.
La pagina tecnica chiama il vero `GET /api/health` tramite HttpClient XHR
(trasporto predisposto per il futuro avanzamento upload). Mostra attesa, esito
e possibilità di riprovare; timeout 5 secondi. Il controllo NestJS verifica anche
il database. Il backend deve essere avviato separatamente: nessun mock in esecuzione.

## Configurazione

Solo variabili di ambiente, senza segreti nel bundle:

- `API_BASE_URL`: prefisso API pubblico; default `/api`.
- `API_PROXY_TARGET`: destinazione del proxy di sviluppo; default `http://localhost:3000`.

```sh
API_PROXY_TARGET=http://localhost:3001 npm start
API_BASE_URL=https://api.dominio.it/api npm run build
```

Gli script `prestart`, `prebuild`, `prewatch`, `pretest` e `pretypecheck` generano
configurazione locale ignorata da Git. Riavviare/ricompilare dopo un cambiamento.
Se si usa direttamente `ng`, eseguire prima `npm run configure`.
Il proxy `/api/**` opera soltanto con `npm start`: in produzione configurare un
reverse proxy per `/api` oppure impostare un URL API assoluto al build e autorizzare
l'origin frontend nel CORS backend. Non usare `.env` come configurazione automatica:
questi script leggono l'ambiente del processo, non caricano file `.env`.

## Struttura

- `core/api`: base URL iniettabile, contratto e servizio health.
- `features/health`: pagina tecnica caricata via router.
- `core/auth`: sessione in memoria, contratto auth, interceptor JWT e guard.
- `features/auth`: login con Reactive Forms.
- `features/assets`: schermata provvisoria protetta, verifica identità e logout.
- `shared`: riservata a componenti e utility realmente condivisi.

Galleria e upload non sono ancora implementati. Nessuna UI definitiva,
Angular Material o libreria di icone aggiunta prima che serva.

## Verifiche

```sh
npm run typecheck
npm test
npm run build
curl --fail http://localhost:4200/api/health
```

I test unitari usano esplicitamente HttpTestingController per successo, errore e
riprova: non dimostrano la connessione reale. Il curl sul server Angular verifica
il proxy verso NestJS; la pagina `/health` permette il controllo dal browser.

## Esito inizializzazione (27 novembre 2026)

- Build production, typecheck Angular e 3 test unitari: superati.
- Chiamata reale diretta a NestJS su porta 3000 e via proxy Angular su porta 4200:
  HTTP 200, `status: ok`, `database: up`.
- Browser Chromium con playwright-cli: redirect a `/health`, richiesta reale
  `/api/health` 200 e messaggio di successo; nessun errore o warning in console.
- Queste verifiche descrivono il servizio locale al momento del controllo;
  non sostituiscono i futuri E2E dei flussi applicativi.

## Autenticazione

Contratto effettivo letto dal codice NestJS:

- `POST /api/auth/login`: `{ email, password }` → `{ accessToken, tokenType: 'Bearer', expiresIn, user }`.
  `expiresIn` è in secondi; `user` contiene `id`, `email`, `displayName`.
- `GET /api/auth/me`: richiede Bearer JWT e restituisce lo stesso formato utente.
- Errori: `{ statusCode, code, message, details? }`; credenziali errate producono
  `401 INVALID_CREDENTIALS`, il rate limit produce `429 RATE_LIMITED`.

Token e utente restano esclusivamente in memoria: nessuna scrittura in cookie,
localStorage o sessionStorage. Dopo refresh o chiusura della scheda occorre accedere
nuovamente. Non esistono endpoint di refresh o logout: Esci cancella la sessione
locale; il JWT già emesso resta valido sul server fino a scadenza. La password viene
svuotata dopo ogni esito del login; gli invii concorrenti sono bloccati.

La scadenza locale usa il minore fra `exp` del JWT e `expiresIn`, con timer automatico
e controllo aggiuntivo prima di usare il token. Leggere `exp` non verifica la firma:
autenticazione e autorizzazione effettive rimangono responsabilità di NestJS.
Un `401` di una richiesta autenticata elimina la sessione e riporta al login con un
messaggio di scadenza. Una risposta vecchia non elimina una nuova sessione.
Errori di rete, timeout (15 secondi), validazione, credenziali, permessi, rate limit e
servizio indisponibile hanno messaggi controllati: nessun testo arbitrario del server
viene mostrato. Nessun retry automatico del login.

L'interceptor invia Bearer soltanto all'origin e al percorso dell'API configurata,
escludendo login e health. La guard protegge `/assets`; il return URL è limitato alla
sezione interna `/assets`. La schermata provvisoria chiama `/auth/me` e offre Riprova
per gli errori recuperabili. Non anticipa le funzionalità della galleria.

### Verifica auth (27 novembre 2026)

- 16 test unitari con HTTP simulato: login, errori, timeout, invii duplicati, logout,
  guard, scadenza, risposte tardive, token malformato/scaduto, redirect e isolamento
  del Bearer dagli URL esterni; inclusi i precedenti test health e app.
- Chromium con NestJS reale: guard → credenziali errate 401 → login 200 →
  `/auth/me` 200 con Bearer → logout → rotta protetta negata → nuovo login →
  refresh che richiede nuovamente accesso. Web storage vuoto.
- Scadenza automatica dopo un login reale, accelerando l'orologio del browser:
  ritorno al login e messaggio di sessione scaduta. Non è una verifica del decorso
  reale del tempo o della scadenza server, che non è stata modificata.
- Login a 390 px senza overflow orizzontale. Safari e Firefox non verificati.

## Fasi frontend 2–3: archivio fotografico (verifica iniziale, superata dal collaudo API v1 sotto)

Design system locale in `src/styles.scss`: gesso #f3f3f0, carta #fff,
grafite #242522, testo secondario #686a63, bordi #d4d5ce. Helvetica Neue con
fallback locali; nessun font remoto. Shell con navigazione laterale desktop,
header compatto mobile, focus visibile e movimento ridotto. I riferimenti forniti
sono ispirazione di composizione, senza riutilizzarne loghi o fotografie.

`AssetService` segue il contratto documentato in PROGETTAZIONE: GET lista con
page/limit/q/tag/status, GET dettaglio, POST multipart `file`, PATCH `{status}`.
Il modulo asset non esisteva ancora nel backend al momento dell'implementazione:
la compatibilità del DTO e degli URL media va confermata con Claude quando sarà
implementato. Non sono state aggiunte API o modifiche backend.

La coda usa al massimo due richieste XHR contemporanee, progressi misurati dagli
eventi HTTP e stato elaborazione dopo la trasmissione. Successo solo dopo risposta
HTTP positiva; nessuna progressione temporizzata. Errori isolati per file e visibili
fino alla chiusura esplicita. Nessun retry automatico di upload per errori generici; fa eccezione il solo
429 RATE_LIMITED documentato prima della ricezione del file (vedi sotto).
Logout/scadenza eliminano la coda e annullano le richieste client: ciò non garantisce
l'annullamento di un'elaborazione già avviata sul server. Ricaricare la lista prima
di ripetere un upload incerto. Il refresh perde la coda in memoria.

Galleria paginata con filtri nell'URL; dettaglio con canvas contain, metadati null
esplicitamente non disponibili, revisione confermata solo dal server. URL media
API privati caricati come blob con HttpClient e revocati alla distruzione, Bearer
mai inserito negli URL. Nessuna chiamata AI, nessun asset dimostrativo in produzione.

Verifica: build production, typecheck e 19 test passati. I test della coda e del
contratto HTTP sono simulati e non attestano il funzionamento del backend asset.
Browser Chromium: login reale riuscito e GET asset reale 404, mostrato come funzione
non disponibile; layout senza overflow a 1280, 1920, 768 e 390 px. Upload, media e
revisione reali rimangono da collaudare con gli endpoint implementati. Safari e
Firefox non verificati. Le immagini fotografiche della galleria proverranno soltanto
dalle risposte API, non da dati inventati.

## Allineamento e collaudo API v1 — 27 novembre 2026

Questa verifica sostituisce i limiti di integrazione riportati sopra. Contratto:
`docs/API.md`. Il backend asset è ora disponibile e non è stato modificato.

- DTO completi Summary/Detail; success upload soltanto con HTTP 201.
- Tutti i file selezionati raggiungono la validazione del contenuto lato server,
  indipendentemente dall'estensione. Errori file identificati per codice, con
  messaggio pubblico del server per formato, dimensioni o immagine corrotta.
- URL firmati assoluti usati invariati in img src, senza Bearer né blob; recupero
  esplicito dell'immagine con ricaricamento lista/dettaglio in caso di errore.
- capturedAt formattato come testo civile EXIF, inclusi i secondi: nessuna istanza
  Date, DatePipe, UTC o conversione DST. createdAt mantiene il normale formato
  della data di upload. Campi EXIF null restano Non disponibile.
- page/limit/q/tag/status conservati nell'URL; selettore 12/24/48 per pagina,
  limiti input coerenti e ritorno pagina precedente anche su pagina oltre il totale.

### Risultati effettivi con Chromium e NestJS locali

Immagini sintetiche create con Sharp in /tmp/icon-live-fixtures, senza foto personali.
Caricate nel database/storage locale 15 immagini di test, lasciate disponibili
per ispezione; nessuna cancellazione del catalogo effettuata.

- Primo batch: 14 successi 201 e due rifiuti di formato 415; 16 eventi progress XHR
  osservati con byte trasmessi e totale reali. Nessuna animazione simulata. In locale
  i file piccoli possono completare il trasferimento in un solo evento.
- Secondo batch: JPEG realmente troncato rifiutato 422; PNG con estensione .bin
  accettato 201. Gli altri file proseguono e gli errori restano nella coda.
- Thumbnail e preview caricate via URL firmati; GET media senza JWT 200;
  firma alterata rifiutata con 403. Nessuna attesa della scadenza naturale degli URL.
- JPEG EXIF orientamento 6 mostrato 1600 × 2400; data fotocamera
  2025-03-30T02:30:00 mostrata 30/03/2025 02:30:00, invariata nel cambio DST;
  marca/modello sintetici presenti, EXIF assenti sul PNG indicati correttamente.
- Paginazione di 14 risultati in 12+2, ricerca nome, filtro stato APPROVED e
  filtro tag inesistente in AND (risultato vuoto). Nessun tag positivo creato:
  i test non integrano l'AI e il contratto non permette modificarli.
- Approvazione riletta da API tornando alla galleria e riaprendo il dettaglio;
  verificata anche reversibilità Scartata → Da rivedere.
- Layout senza overflow orizzontale a 1440, 1280, 1920, 768 e 390 px;
  screenshot desktop e mobile ispezionati. Safari e Firefox non eseguiti.
- Typecheck, 21 test unitari e build production superati. I test unitari continuano
  a usare HttpTestingController dichiarato; il collaudo browser sopra usa API reali.

Nessuna chiamata AI, commit o push.

### Upload: pausa per rate limit

Su `429 RATE_LIMITED` la coda sospende i nuovi invii per i secondi indicati da
`Retry-After`. Il file resta in attesa, senza essere contato come fallito, e viene
riprovato automaticamente nella sua posizione. Le richieste già in corso possono
terminare; selezionare altri file non aggira la pausa. Ulteriori 429 estendono la
scadenza se necessario. Logout/scadenza sessione e distruzione del servizio annullano
il timer. Header mancante o non valido: attesa prudente di 60 secondi; valore zero:
attesa minima di un secondo. La UI comunica la pausa e l'ora prevista di ripresa.
Test con HTTP simulato e timer controllato coprono ripresa dello stesso File,
concorrenza, nuovi file durante pausa, estensione, logout, fallback e messaggio UI.
