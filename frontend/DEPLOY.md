# Deploy del frontend ICON

Online dal 29 novembre 2026 su https://icon-o34c.onrender.com. In produzione il frontend **non** è un
sito statico separato: il build Angular viene servito dal backend NestJS sullo
stesso dominio dell'API (Angular su `/`, API su `/api`). Procedura completa e
`render.yaml`: [docs/DEPLOY.md](../docs/DEPLOY.md).

```sh
cd frontend
npm ci
MAX_UPLOAD_BYTES=20971520 npm run build   # API_BASE_URL resta /api (default)
```

- `API_BASE_URL` resta il percorso relativo `/api`: stesso dominio, quindi il
  cookie di sessione `SameSite=Strict` viene inviato e non serve CORS.
- `MAX_UPLOAD_BYTES` deve essere uguale a quello del backend: il contratto v1.7
  non espone un endpoint di configurazione. Default in entrambi: 26214400 byte
  (25 MiB). Con il `render.yaml` del repository il backend usa 20971520 byte
  (20 MiB), e il build su Render legge la stessa variabile. La validazione del
  server resta autorevole; non copiare il `.env` del backend nel frontend.
- Il backend serve il build da `FRONTEND_DIST_DIR` (`../frontend/dist/icon/browser`):
  `index.html` senza cache, asset con hash in cache immutabile, fallback SPA per
  le rotte del client, mai per `/api`.
- Sessione: JWT solo nel cookie HttpOnly; nel codice solo il token CSRF in
  memoria. Nessun token in localStorage o sessionStorage, nessun service worker.
- Un deploy statico su un dominio diverso dall'API **non è supportato**: il
  cookie `SameSite=Strict` non verrebbe inviato. `public/_redirects` resta solo
  per compatibilità con hosting statici usati in collaudo.

Smoke test locale del build (proxy locale opzionale, non fa parte del deploy):

```sh
python3 scripts/serve-static.py --api http://localhost:3000 --port 4300
# Aprire http://127.0.0.1:4300/assets e verificare anche refresh su /assets/<uuid>.
```

Test E2E ripetibile con backend reale e dati sintetici:

```sh
ICON_DEMO_EMAIL='utente-demo' ICON_DEMO_PASSWORD='password-locale' \
python3 scripts/e2e-real.py --base http://127.0.0.1:4300 \
  --fixtures /percorso/fixture-sintetiche --prefix qa-v11- --output /tmp/icon-qa
```

Generare prima fixture con un prefisso nuovo per ogni esecuzione:

```sh
node e2e/create-fixtures.mjs /tmp/icon-qa-fixtures qa-esecuzione-
```

Passare lo stesso prefisso e percorso alla suite. Il generatore usa Sharp già
installato nel backend, senza modificarlo; non è una dipendenza del build frontend.
La suite richiede tre JPEG con suffissi shirt.jpg, bag.jpg e shoe.jpg, EXIF `2025:03:30 02:30:00`, più un file invalido e uno oltre
il limite configurato. Usa l'installazione locale di playwright-cli. Le credenziali
sono passate solo tramite ambiente e file temporaneo con permessi 600, rimosso al
termine. Non impostare credenziali reali in questa documentazione o nel codice.
La suite crea asset nel catalogo locale e avvia analisi reali; usare solo fixture
non riservate e un account di test. I risultati AI falliti sono registrati, non
sostituiti con dati simulati. Non ripetere sullo stesso prefisso senza aggiornare
il test/pulire manualmente gli asset già creati: i conteggi cambierebbero.

Audit UI ripetibile su asset già creati dalla suite (non avvia nuove analisi):

```sh
ICON_DEMO_EMAIL='utente-demo' ICON_DEMO_PASSWORD='password-locale' \
python3 scripts/e2e-real.py --audit --base http://127.0.0.1:4300 \
  --prefix qa-esecuzione- --output /tmp/icon-qa
```

Axe è una dipendenza di sviluppo, caricata localmente nella pagina del test, non
inclusa nell'applicazione. L'audit controlla login, galleria, dettaglio e health,
le larghezze 320/390/768/1280/1920 e produce screenshot senza modificare i dati.

Collaudo del polish (contratto 1.4), senza upload o nuove analisi:

```sh
ICON_DEMO_EMAIL='utente-demo' ICON_DEMO_PASSWORD='password-locale' \
python3 scripts/e2e-real.py --polish --base http://127.0.0.1:4300 \
  --prefix qa-verified- --output /tmp/icon-polish
```

Usare il prefisso di **tre fixture non riservate già presenti** (una con suffisso
shirt). Verifica ricerca digitata, stati, quantità, densità, selezione tra pagine,
sette export CSV reali, dialogo/tastiera, drag di un file troppo grande, rete offline
e recupero, favicon, axe e responsive. Le richieste `/analyze` sono bloccate per
sicurezza; la suite fallisce se vengono tentate. Nessuna analisi riuscita viene
simulata. Le API CSV richiedono il contratto 1.4.

Per verificare anche nuovi upload senza utilizzare i provider AI:

```sh
ICON_DEMO_EMAIL='utente-demo' ICON_DEMO_PASSWORD='password-locale' \
python3 scripts/e2e-real.py --upload-safe --base http://127.0.0.1:4300 \
  --prefix qa-polish- --output /tmp/icon-upload-safe
```

Questa suite **crea due asset sintetici** JPEG/PNG e invia un file invalido al
backend reale. Le richieste di analisi automatica vengono deliberatamente bloccate
nel browser, prima di raggiungere i provider. Verifica upload, rigetto del file
invalido, progresso XHR e riepilogo. Non simula un successo AI. Evitare ripetizioni
inutili: gli asset di test restano nel catalogo e non esiste una pulizia automatica.

## Collaudo del feedback manuale (contratto 1.5)

Il backend deve includere `displayName`, PATCH `/assets/:id/name` e DELETE
`/assets/:id`. Il proxy statico locale inoltra anche DELETE. Dalla cartella frontend,
con il build e il proxy avviati come sopra:

```sh
node e2e/create-folder-fixtures.mjs /tmp/icon-folder-fixtures qa-esecuzione-nuova-
ICON_DEMO_EMAIL='utente-demo' ICON_DEMO_PASSWORD='password-locale' \
python3 scripts/e2e-real.py --manual-qa --base http://127.0.0.1:4300 \
  --fixtures /tmp/icon-folder-fixtures --prefix qa-esecuzione-nuova- \
  --output /tmp/icon-manual-qa
```

Usare una directory e un prefisso nuovi, con lettere/numeri/trattini. Il generatore
crea tre immagini sintetiche pubbliche e due file invalidi, distribuiti tra
sottocartelle, più una cartella vuota. Legge Sharp già installato senza cambiare
il backend. La suite verifica il selettore nativo di directory e il drop di una
directory reale tramite Chromium CDP, non voci filesystem simulate.

Upload, revisione, rinomina, elenco, media e cancellazione usano il backend reale.
La suite modifica ed elimina esclusivamente i tre asset con il proprio prefisso;
fallisce se il prefisso esiste già. Alla conclusione elimina tramite UI le fixture
create. Se interrotta, controllare gli asset del prefisso prima di ripartire e
non cancellare fotografie estranee al test.

Per evitare costi, **solo** le richieste `/analyze` sono intercettate nel browser
con `503 AI_SUSPENDED` e `Retry-After: 3600`, prima del backend. È un errore
deliberatamente iniettato: non dimostra un successo AI. Le barre upload si basano
sugli eventi XHR reali; gli errori MIME sono risposte 415 del server.

Sono verificati navigazione tra pagine e scorciatoie escluse dai dialoghi/campi,
toolbar durante scroll, ripristino del contesto, conferma di eliminazione, selezioni,
profilo/logout e larghezze 320/390/768/1280/1920. Gli audit Axe della coda espandono
temporaneamente tutte le righe per misurarne il contrasto, quindi ripristinano il
layout reale prima delle interazioni e degli screenshot. Gli altri audit usano il
layout effettivo. Limiti: Chromium con viewport mobile, non dispositivi iOS fisici.

La regressione `--polish` resta complementare per ricerca, filtri e sette modalità
CSV; richiede tre fixture sintetiche già presenti. Resoconto e log del collaudo:
[qa/manual-feedback/REPORT.md](qa/manual-feedback/REPORT.md).
