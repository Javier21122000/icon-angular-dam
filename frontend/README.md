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
