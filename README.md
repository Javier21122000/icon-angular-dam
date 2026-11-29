# ICON

**Photographic workspace** — un'applicazione web per caricare, analizzare, revisionare ed esportare le fotografie di uno shooting e-commerce.

**Demo online:** https://icon-o34c.onrender.com
Le credenziali dell'utente demo vengono fornite su richiesta: non sono pubblicate nel repository. Il servizio usa il piano gratuito di Render e si sospende dopo circa 15 minuti di inattività, quindi il primo accesso può richiedere fino a un minuto.

| Documento | Contenuto |
|---|---|
| [docs/PROGETTAZIONE.md](docs/PROGETTAZIONE.md) | Requisiti, modello dati, decisioni architetturali |
| [docs/API.md](docs/API.md) | Contratto REST implementato (v1.7), errori, sessione |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Procedura di deploy Render + Supabase + Groq, variabili d'ambiente, smoke test |
| [docs/AI-VALUTAZIONE.md](docs/AI-VALUTAZIONE.md) | Confronto reale dei modelli AI e politiche sui dati |
| [frontend/README.md](frontend/README.md) | Comportamento dell'interfaccia, verifiche e collaudi del frontend |
| [backend/README.md](backend/README.md) | Avvio, script e test del backend |
| [AGENTS.md](AGENTS.md) | Regole di collaborazione con gli agenti AI |

---

## Origine e obiettivi

ICON nasce come prova tecnica: progettare e mettere online, in tre giorni (27–29 novembre 2026), un piccolo DAM (*Digital Asset Management*) per il flusso di lavoro di uno shooting e-commerce.

Gli obiettivi di partenza sono gli otto requisiti dell'MVP definiti in [PROGETTAZIONE.md](docs/PROGETTAZIONE.md#funzionalità-dellmvp):

| | Requisito | Stato |
|---|---|---|
| R1 | Accesso con utente demo e API protette | ✅ sessione con cookie HttpOnly e CSRF |
| R2 | Upload multiplo con avanzamento reale per file | ✅ file e cartelle, coda con concorrenza 2 |
| R3 | Galleria con thumbnail e dettaglio | ✅ due densità, paginazione, viewer a tutto schermo |
| R4 | Metadati reali | ✅ dimensioni, peso, data di scatto e fotocamera da EXIF |
| R5 | Tag e descrizione generati dall'AI | ✅ Groq con Zero Data Retention |
| R6 | Stati di revisione e filtri | ✅ da rivedere / approvata / scartata, filtri per stato, tag e testo |
| R7 | Errori gestiti file per file | ✅ gli altri upload proseguono |
| R8 | Export CSV apribile in Excel | ✅ sette ambiti di esportazione, BOM UTF-8 e separatore `;` |

Il principio guida è stato l'**affidabilità del flusso di revisione**: nessun dato inventato, errori dichiarati con il loro codice e nessun segreto o fotografia riservata nel repository.

## Identità visiva e scelte UX/UI

- **Fotografia al centro**: superfici neutre (`#f5f5f7` e bianco), testo `#1d1d1f`, bordi sottili e font di sistema. L'interfaccia lascia spazio alle immagini.
- **Identità tipografica**: il marchio ICON monumentale nella pagina di accesso ("Ogni scatto. Il suo spazio."), una barra superiore orizzontale e titoli con punto finale ("Fotografie.").
- **Icone SVG proprie**, della stessa famiglia, senza librerie di componenti esterne.
- **Desktop-first e responsive**: galleria a 3 o 5 colonne su desktop, 2 o 3 su mobile; layout dedicati per login e dettaglio su telefono.
- **Revisione rapida**: toolbar sempre raggiungibile, frecce ← → per passare tra le foto anche oltre la pagina, viewer a tutto schermo con zoom, pan, Adatta e 1:1.
- **Accessibilità**: focus visibile, gestione del focus nei dialoghi, `Esc` per chiudere, scorciatoie disattivate nei campi di testo; controlli automatici con axe-core nei collaudi.
- **Aiuto contestuale**: una guida rapida in cinque passaggi sugli elementi reali dell'interfaccia (al primo accesso) e un menu Aiuto con scorciatoie e informazioni.

## Funzionalità

**Principali**
- Accesso con sessione persistente: un refresh non chiede un nuovo login.
- Upload di JPEG e PNG, anche da cartelle e sottocartelle, con validazione del contenuto lato server, progresso in byte ed esito per file.
- Thumbnail e preview WebP generate con Sharp; metadati EXIF letti senza conversioni di fuso orario.
- Analisi AI automatica dopo l'upload: tag (colore, tipo di prodotto, sfondo, dettagli), descrizione breve e tipologia di scatto (su modello, manichino, still life, dettaglio), validati dal server.
- Revisione: Approva, Scarta, Da rivedere.
- Ricerca per nome, tag e descrizione; filtri per stato e tag; paginazione 12/24/36/48.
- Export CSV: archivio intero, risultati filtrati, selezione, ultime N, singolo stato.

**Aggiuntive**
- Selezione multipla persistente tra pagine (fino a 1.000 fotografie), con eliminazione ed export della selezione.
- Rinomina (il nome originale resta immutabile) ed eliminazione definitiva con rimozione dei file garantita.
- Viewer dell'originale con download byte per byte dal server.
- Coda AI resiliente: pausa automatica quando le quote gratuite sono esaurite, ripresa con `Retry-After`.
- Guida rapida, menu Aiuto e navigazione completa da tastiera.

## Architettura

```mermaid
flowchart LR
    B[Browser] -->|HTTPS, stesso dominio| W[Render Web Service]
    W -->|"/"| F[Angular 22 compilato]
    W -->|"/api"| A[NestJS 12]
    A -->|TypeORM, TLS| P[(PostgreSQL<br/>Supabase)]
    A -->|service_role| S[(Bucket privato<br/>Supabase Storage)]
    A -->|ZDR| G[Groq<br/>qwen3.8-27b]
    A --- X[Sharp + exifr]
```

| Livello | Tecnologia | Ruolo |
|---|---|---|
| Frontend | Angular 22, componenti standalone, signals, routing lazy, SCSS | Interfaccia, coda di upload e di analisi, sessione |
| Backend | NestJS 12 (ESM), Express, class-validator | API REST sotto `/api`, autenticazione, rate limit |
| Persistenza | TypeORM 1 con migrazioni scritte a mano, PostgreSQL (17 su Supabase) | Utenti, asset, outbox delle eliminazioni |
| Immagini | Sharp, exifr | Validazione, orientamento, thumbnail e preview WebP, EXIF |
| Storage | Supabase Storage (bucket privato) in produzione, filesystem in locale | Originali e derivati, mai accessibili direttamente dal browser |
| AI | Groq (API compatibile OpenAI), architettura multi-provider con OpenRouter | Tag e descrizione con schema JSON validato dal server |
| Deploy | Render (un Web Service Free), Supabase Free | NestJS serve anche il frontend: un solo dominio, niente CORS |

Scelte rilevanti:
- **Immagini tramite URL firmati HMAC con scadenza**: un `<img>` non invia header di autenticazione, quindi le miniature passano dall'API con una firma, mentre l'originale richiede la sessione.
- **Provider AI dietro un'interfaccia comune** con dichiarazione delle condizioni sui dati: un provider che non rispetta Zero Data Retention o `data_collection=deny` viene escluso all'avvio e non è mai usato come ripiego.
- **Eliminazione con outbox**: record e chiavi dei file vengono cancellati in una transazione; i file vengono rimossi dopo, con nuovi tentativi automatici. Nessun record senza file e nessun file orfano definitivo.
- **Servizio unico**: con il cookie `SameSite=Strict`, frontend e API devono stare sullo stesso sito.

Dettagli: [PROGETTAZIONE.md](docs/PROGETTAZIONE.md) e [API.md](docs/API.md).

## Evoluzione in tre giorni

Il prodotto è cresciuto per fasi, ognuna chiusa da prove reali nel browser e dal feedback dell'utente. Il contratto REST è passato dalla v1.1 alla v1.7, sempre aggiornato insieme da frontend e backend.

**27 novembre — fondamenta.** Struttura del repository, progettazione e regole per gli agenti. NestJS con PostgreSQL, migrazioni, utente demo e autenticazione JWT. Inizializzazione di Angular. Upload con Sharp ed EXIF, galleria, dettaglio e stati di revisione, con URL firmati per le immagini.

**28 novembre — AI e prima interfaccia completa.** Valutazione reale dei modelli gratuiti su OpenRouter (Gemma 4, Nemotron), documentata in [AI-VALUTAZIONE.md](docs/AI-VALUTAZIONE.md). Integrazione dell'analisi e dell'export CSV. Primo collaudo end-to-end del frontend con API reali, poi una revisione di art direction: pagina di accesso tipografica, barra superiore al posto della sidebar, galleria ampia o compatta.

**29 novembre — collaudo manuale, rifiniture e release.**
- Passaggio a **Groq** come provider principale, con architettura multi-provider e quote gestite.
- Il collaudo manuale ha portato a upload di cartelle, una coda più chiara, toolbar di revisione fissa, navigazione da tastiera tra le pagine, rinomina ed eliminazione, selezione multipla ed export esteso.
- Viewer degli originali, poi la correzione della navigazione da tastiera nel viewer: le frecce smettevano di funzionare dopo pochi cambi di foto.
- Guida rapida e menu Aiuto.
- Revisione pre-release del repository: segreti, materiali QA e coerenza della documentazione.
- Sessione con cookie HttpOnly e CSRF, servizio unico, configurazione di Supabase e Groq, deploy e verifica online.

## Problemi incontrati e soluzioni

| Problema | Soluzione |
|---|---|
| I modelli AI gratuiti di OpenRouter erano saturi (`429`) o senza Zero Data Retention | Groq come provider principale, con ZDR attivata e dichiarata; i provider con condizioni sui dati incompatibili sono esclusi dal codice |
| Le quote gratuite di Groq si esauriscono in pochi secondi | Stima dei token prima della chiamata, pausa con `Retry-After` e ripresa automatica della coda; upload e revisione non si fermano |
| Una chiamata AI rimasta appesa superava il timeout | Timeout garantito per ogni tentativo, verificato con un server finto e con chiamate reali |
| La data di scatto EXIF veniva spostata dal fuso orario | Valore grezzo letto da PostgreSQL e mostrato così com'è |
| Le frecce del viewer smettevano di funzionare quando un pulsante si disabilitava durante il caricamento | Ascolto dei tasti a livello di documento con il viewer aperto e focus mantenuto nel dialog |
| Il refresh della pagina chiudeva la sessione (token solo in memoria) | JWT in un cookie HttpOnly, token CSRF in memoria, sessione ripresa all'avvio |
| Il cookie `SameSite=Strict` non funziona tra domini diversi | NestJS serve Angular sullo stesso dominio: un solo servizio Render |
| `migration:generate` proponeva di cancellare indici, vincoli e la colonna della data di scatto | Migrazioni scritte a mano; regola documentata in PROGETTAZIONE e DEPLOY |
| Il limite di upload del browser (25 MB) non coincideva con quello di produzione (20 MB) | Il build del frontend legge la stessa variabile del backend |
| La Data API di Supabase avrebbe esposto le tabelle allo schema pubblico | Data API disattivata, RLS attiva su tutte le tabelle, SSL obbligatorio |
| Durante il deploy la connection string era stata incollata con apici | Valore ricostruito dal file locale senza mostrarlo; la guida descrive l'errore |

## Coordinamento degli agenti e metodologia

ICON è stato sviluppato con più agenti AI, ognuno con un'area definita in [AGENTS.md](AGENTS.md), sotto la responsabilità di Javier Torres:

| Ruolo | Area |
|---|---|
| **Javier Torres** | Decisioni, verifica dei risultati, comprensione del codice; unico responsabile di commit e push |
| **ChatGPT** | Coordinamento, progettazione, priorità e preparazione della spiegazione tecnica |
| **Claude Code** | Backend NestJS, database, autenticazione, upload, AI e test; nelle fasi finali correzioni Angular, revisione pre-release, sessione, deploy e documentazione |
| **Codex** | Frontend Angular: componenti, responsive, integrazione del contratto, code, stati, collaudi E2E |
| **GitHub Copilot** | Revisione indipendente dei diff, regressioni e analisi dei test |

Metodo:
- **Una fase alla volta**, con modifiche ridotte e verificabili; nessuna funzionalità fuori perimetro senza approvazione.
- **Contratto prima del codice**: [API.md](docs/API.md) è versionato e ogni modifica coordina frontend e backend.
- **Nessun commit automatico**: gli agenti presentano diff e risultati, Javier decide.
- **Onestà sui test**: nessun test dichiarato senza esecuzione reale, i mock sono dichiarati come tali, i fallimenti sono riportati.
- **Competenze specialistiche**: skill ufficiali NestJS (autenticazione, test, produzione) consultate per le scelte del backend; `playwright-cli` e axe-core per le verifiche ripetibili nel browser.

## Verifiche e sicurezza

**Test automatici** (ultima esecuzione completa: 29 novembre 2026)

| Suite | Strumento | Esito |
|---|---|---|
| Backend unitari | Vitest | 141 test superati |
| Backend end-to-end su PostgreSQL reale | Vitest + Supertest | 118 test superati (AI e Supabase simulati in locale, dichiarato nei test) |
| Frontend unitari | Vitest + jsdom | 95 test superati (HTTP simulato, dichiarato) |
| Qualità | oxlint, `tsc`, build di produzione | senza errori |

**Collaudi nel browser**: suite ripetibili con fixture sintetiche e API reali, controlli di accessibilità con axe-core, screenshot desktop, tablet e mobile in [frontend/qa/](frontend/qa/).

**Verifica in produzione** (29 novembre 2026): login, refresh, upload di una fotografia sintetica, analisi AI, originale identico byte per byte, export CSV, persistenza dopo il riavvio del servizio, eliminazione con rimozione dei file e logout. Elenco completo dei controlli in [DEPLOY.md](docs/DEPLOY.md#6-verifiche-dopo-il-deploy-smoke-test).

**Sicurezza**
- Password con bcrypt e tempo di risposta uniforme per email inesistenti; rate limit su login, upload e analisi.
- JWT solo nel cookie `__Host-` con `HttpOnly`, `Secure` e `SameSite=Strict`; token CSRF in memoria e confrontato a tempo costante; nessun token nello storage del browser.
- Utente ricaricato a ogni richiesta; ogni asset è filtrato per proprietario.
- Validazione del contenuto delle immagini (non dell'estensione), limiti di peso e di pixel.
- Bucket privato verificato all'avvio; URL delle immagini firmati e a scadenza.
- In produzione l'app non parte con storage locale, URL non HTTPS o database senza TLS.
- AI: Zero Data Retention obbligatoria, `data_collection=deny`, immagine ridotta a 1024 px e senza metadati.
- Nessun segreto nel repository: `.env` ignorati, solo esempi con segnaposto; segreti di produzione solo su Render.

## Limiti attuali

- **Piani gratuiti**: risveglio lento del servizio, poche analisi AI al minuto con Groq, quote limitate di Supabase.
- **Un solo utente demo**: niente registrazione, ruoli o condivisione tra utenti.
- **Sessione senza revoca lato server**: il logout cancella il cookie, ma un token copiato resta valido fino alla scadenza (1 ora).
- **Groq**: eventuali dati conservati risiederebbero negli Stati Uniti; con la ZDR attiva non viene conservato nulla. Per materiale riservato va riconfermato prima dell'uso.
- **Chiave Supabase legacy** (`service_role`): sarà ritirata nei primi mesi del 2027 e richiede un piccolo adeguamento del client storage.
- **Formati**: solo JPEG e PNG (no HEIC né RAW); tag e descrizione non modificabili a mano; nessun cestino.
- **Documentazione API**: il contratto è in [API.md](docs/API.md); non è esposto uno Swagger/OpenAPI.
- **Nessuna pipeline CI**: i test si eseguono in locale.

## Possibili evoluzioni

- Migrazione alle nuove chiavi API di Supabase e revoca delle sessioni lato server.
- Utenti e ruoli (fotografo, revisore, cliente), registrazione e condivisione.
- Modifica manuale di tag e descrizione; cestino con ripristino.
- Supporto HEIC e RAW; versioni dell'immagine.
- Indice trigram per la ricerca su archivi grandi.
- Pipeline CI con test e build a ogni push; documentazione OpenAPI generata.
- Piano a pagamento per un'istanza sempre attiva e quote AI più ampie.

## Avvio in locale

**Prerequisiti:** Node.js 24, npm, PostgreSQL in locale.

```sh
git clone https://github.com/Javier21122000/icon-angular-dam.git
cd icon-angular-dam
```

**Backend** (porta 3000)

```sh
cd backend
cp .env.example .env    # compila DATABASE_URL, JWT_SECRET, MEDIA_URL_SECRET, DEMO_EMAIL, DEMO_PASSWORD
npm ci
npm run migration:run
npm run seed            # crea l'utente demo, una sola volta
npm run start:dev
```

Con `AI_PROVIDER=disabled` (predefinito) tutto funziona tranne l'analisi. Per attivarla: [DEPLOY.md](docs/DEPLOY.md#analisi-ai).

**Frontend** (porta 4200, proxy verso l'API)

```sh
cd frontend
npm ci
npm start
```

Apri http://localhost:4200 e accedi con l'utente demo definito nel `.env`.

**Test**

```sh
cd backend && npm test && npm run test:e2e   # e2e: richiede .env.test con un database dedicato
cd frontend && npm test && npm run build
```

Per provare in locale il servizio unico di produzione: [DEPLOY.md](docs/DEPLOY.md#sviluppo-locale).

---

Progetto di **Javier Torres**.
