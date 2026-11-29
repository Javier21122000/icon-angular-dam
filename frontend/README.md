# ICON — frontend

Angular 22.3, TypeScript strict, componenti standalone, routing lazy, SCSS e
HttpClient XHR. Contratto implementato: [API REST v1.7](../docs/API.md).
Panoramica del progetto e demo online: [README principale](../README.md).

## Avvio e configurazione

Node ^22.22.3 oppure ^24.15.0 (o >=26), npm e dipendenze indipendenti dal backend.

```sh
cd frontend
npm ci
npm start
```

Aprire http://localhost:4200. Senza sessione `/assets` porta al login.

Variabili di ambiente del processo (i file `.env` non vengono caricati automaticamente):

| Variabile | Default | Uso |
|---|---|---|
| API_BASE_URL | /api | Prefisso API pubblico, incluso /api |
| API_PROXY_TARGET | http://localhost:3000 | Solo proxy di sviluppo |
| MAX_UPLOAD_BYTES | 26214400 | Limite preventivo per file, stesso valore del backend |

`npm start`, test, typecheck e build generano la configurazione pubblica ignorata
da Git. Con CLI `ng` diretta eseguire prima `npm run configure`. Nessuna chiave AI,
segreto o credenziale deve entrare nel bundle. Il backend non espone un endpoint
configurazione: allineare MAX_UPLOAD_BYTES nei due ambienti di deploy.

## Comportamento

- Sessione con cookie HttpOnly (`Secure` e `SameSite=Strict` in produzione): il
  JWT non è accessibile al codice. All'avvio `GET /api/auth/session` riprende la
  sessione, quindi un refresh non richiede un nuovo accesso. Il token CSRF resta
  solo in memoria e accompagna ogni POST/PATCH/DELETE. Logout e scadenza svuotano
  le code e annullano le richieste client; il logout cancella il cookie sul server,
  ma non garantisce l'annullamento di lavoro già iniziato.
- Galleria paginata: ricerca e tag automatici con debounce di 300 ms, stato e
  quantità immediati. Richieste superate annullate, pagina azzerata e filtri nell'URL.
  Quantità 12/24/36/48 distinta dalla densità ampia/compatta. Thumbnail lazy;
  card non visibili ottimizzate con content-visibility. Dettaglio con canvas contain,
  EXIF originali e revisione persistente. La toolbar resta raggiungibile durante lo
  scroll; precedente/successiva e ArrowLeft/ArrowRight attraversano anche le pagine,
  conservando filtri e quantità. I campi di scrittura e i dialoghi escludono le
  scorciatoie. Ritorno alla libreria con ripristino della posizione di scroll.
- capturedAt è ora civile della fotocamera: formattazione testuale senza DatePipe,
  UTC o conversioni DST. createdAt e aiAnalyzedAt sono invece timestamp UTC.
- Upload indipendenti, concorrenza 2. Validazione preventiva del peso; contenuto e
  tipo verificati dal server, non dall'estensione. Progressi reali in byte e fase
  elaborazione separata dal successo 201. Errori per file persistenti fino a chiusura.
- Selezione di cartelle e drop ricorsivo di cartelle/sottocartelle nei browser che
  espongono le API filesystem del drag. I file entrano nella stessa coda; percorsi
  relativi visibili solo localmente, senza creare cartelle nel backend. Errori di
  lettura locali distinti dagli errori HTTP; gli altri file continuano. JPEG/PNG,
  massimo 25 MiB per file con configurazione predefinita; HEIC non supportato.
- 429 RATE_LIMITED sospende tutti i nuovi upload per Retry-After, poi riprova lo
  stesso file. Richieste già in corso possono terminare. Header mancante/invalido:
  pausa prudente 60 secondi; valore zero: minimo un secondo.
- Ogni upload 201 accoda automaticamente l'analisi. Coda AI distinta, massimo 2
  richieste concorrenti, timeout 120 secondi e deduplicazione per ID. Analisi fallita
  non significa upload fallito e non cambia la revisione. Dopo un errore il client
  rilegge lo stato persistito; risposte tardive non sovrascrivono retry o dati nuovi.
- AI_UNAVAILABLE ferma le nuove analisi per la sessione. AI_SUSPENDED e
  AI_RATE_LIMITED sospendono la coda per Retry-After e poi la riprendono, senza
  bloccare gli upload. Gli altri fallimenti offrono retry manuale. La scheda mostra stati AI,
  tag filtrabili e descrizione, senza contenuti inventati come fallback. Il contratto
  non permette l'editing manuale di tag/descrizione: si aggiornano dai risultati AI.
  Nessuna riesecuzione forzata delle analisi già completate viene proposta dalla UI.
- Immagini tramite URL firmati invariati in img src, senza JWT. Il dettaglio e
  Aggiorna archivio e anteprime consentono di ottenere URL nuovi quando scadono.
- Selezione esplicita fino a 1.000 fotografie, mantenuta tra pagine, filtri e dettaglio
  durante la sessione. Seleziona pagina agisce solo sui risultati visibili; i nuovi
  risultati non vengono selezionati automaticamente. Logout/scadenza cancellano
  selezione e densità. Nessuna persistenza dei dati di selezione in localStorage.
- Esporta apre un dialogo con sette ambiti REST 1.4: archivio, filtri applicati,
  selezione, ultime N (1–10.000) o singolo stato di revisione. GET per filtri/latest;
  POST con ids per la selezione. Mai page/limit nell'export. HttpClient con il cookie
  di sessione (e il token CSRF sulla POST), blob invariato, filename da Content-Disposition e conteggio da X-Export-Count;
  avviso se alcuni ID selezionati vengono omessi dal server.
- Upload principale sempre visibile. Coda nel flusso della pagina, riducibile;
  riepilogo trasferimento ponderato sui byte dei file non falliti. Se un progresso
  è ignoto, il riepilogo resta indeterminato. 100% trasferito non significa 201
  ricevuto o analisi AI completata. File falliti contati separatamente.
- Ogni riga mantiene la propria barra, il testo e un indicatore SVG: check verde
  per successo, croce rossa per rifiuto, orologio per attesa/elaborazione. Riepilogo
  immediato dei successi/errori e filtro dei soli problematici, inclusi errori AI.
  Un lotto con rifiuti resta segnalato anche quando il trasferimento è concluso.
- Badge di revisione condivisi tra card e dettaglio, con testo, colore e SVG.
  La posizione mostra il totale dei risultati; una foto che esce dai filtri dopo
  una modifica viene dichiarata fuori dai risultati, senza inventarne l'indice.
- Rinomina tramite PATCH `/assets/:id/name`: `displayName` in galleria e dettaglio,
  `originalName` immutabile nei metadati. Dialogo con validazione e gestione degli
  errori server. Eliminazione definitiva solo dopo conferma esplicita e DELETE
  riuscita: rimozione da selezioni/coda, aggiornamento conteggi e passaggio alla
  fotografia seguente o alla libreria. Un conflitto 409 non rimuove la fotografia.
- Controllo Profilo discreto con logout; nessuna etichetta del nome demo nella UI.

## Verifiche

```sh
npm run typecheck
npm test
npm run build
```

I test unitari dichiarano HTTP simulato. La suite browser usa Chromium e API reali,
con fixture sintetiche generate localmente: [istruzioni](DEPLOY.md).

[Resoconto del 28 novembre 2026, risultati e schermate](qa/2026-11-28/REPORT.md).
Nel collaudo iniziale il provider reale restituiva AI_NO_COMPATIBLE_PROVIDER: il frontend
mostrava l'errore. Il percorso di successo e l'aggiornamento di tag/descrizione sono
coperti da test HTTP simulati e, dal 29 novembre 2026, verificati in produzione con
Groq su una fotografia sintetica ([smoke test](../docs/DEPLOY.md#6-verifiche-dopo-il-deploy-smoke-test)).

## Deploy

In produzione il build `dist/icon/browser` è servito dal backend NestJS sullo stesso
dominio dell'API, in un unico Web Service Render: https://icon-o34c.onrender.com.
Build e configurazione: [DEPLOY.md](DEPLOY.md); procedura completa:
[docs/DEPLOY.md](../docs/DEPLOY.md).

## Art direction definitiva

[Revisione UI/UX, screenshot e collaudo senza consumo AI](qa/art-direction/REPORT.md).
La shell ora è orizzontale, la galleria offre densità ampia/compatta e la coda upload
è riducibile. AI_SUSPENDED e AI_RATE_LIMITED rispettano Retry-After sospendendo
solo le analisi: gli upload continuano e gli stati di revisione restano indipendenti.
Le verifiche precedenti sul provider riportate nei report datati restano storiche;
il nuovo audit legge risultati esistenti senza avviare nuove inferenze.

## Visual polish e contratto 1.4

[Report aggiornato, test e schermate desktop/mobile](qa/visual-polish/REPORT.md).
Ricerca automatica, radio/disclosure accessibili, selezione esplicita e dialogo CSV
sono verificati sul build statico con il backend reale. La suite `--polish` usa
fixture già presenti e blocca preventivamente le chiamate AI; non crea asset né
consuma quote dei provider. Gli altri report restano evidenze storiche.

## Collaudo manuale e contratto 1.5

[Cartelle, upload, revisione, rinomina/eliminazione: test e schermate](qa/manual-feedback/REPORT.md).
La suite `--manual-qa` usa importazione nativa di cartelle e API reali per upload,
revisione, rinomina ed eliminazione delle sole fixture sintetiche create dal test.
Intercetta esclusivamente l'analisi automatica con un errore dichiarato
`503 AI_SUSPENDED`: nessuna quota AI consumata e nessun successo AI simulato.

## Azioni sulle selezioni prima del deploy

La toolbar offre selezione di tutti i risultati dei filtri applicati, export nel
 dialogo CSV esistente, eliminazione definitiva e deselezione. La selezione completa
legge le pagine da 100 in sequenza, aggiorna gli ID solo a lettura conclusa e li
unisce alle selezioni esplicite già presenti. Non è una selezione dinamica: nuovi
asset non vengono aggiunti automaticamente. Il catalogo può cambiare durante la
lettura; il backend non offre una snapshot transazionale della ricerca.

Il dialogo di eliminazione congela gli ID e mostra il numero esatto. Invia DELETE
individuali con concorrenza 2; solo i successi sono rimossi da selezione e code.
409 e altri errori restano visibili e selezionati, senza retry automatici. Al termine
vengono aggiornati elenco e conteggi se ci sono eliminazioni riuscite. Chiudere la
pagina interrompe le richieste client e gli ID non ancora inviati; non annulla
una cancellazione già ricevuta dal server.

Seleziona tutti non tronca la ricerca a 1.000 elementi; questo resta il limite REST
per un singolo export CSV di ID selezionati ed è comunicato nella toolbar e nel
dialogo esistente. Nessun CSV parziale viene scaricato senza avviso.

Verifica circoscritta: 19 test HTTP simulati nelle suite `selection-actions.spec.ts`
e `gallery-polish.spec.ts`, typecheck e build superati. Nessun nuovo audit browser,
screenshot o intervento backend per questa modifica.

## Workspace operativo di revisione

Le azioni collettive e i loro messaggi compaiono solo con almeno una foto
selezionata. A zero selezioni rimangono i checkbox e Seleziona pagina.

Oltre 1000 px di larghezza, il dettaglio occupa l'altezza del viewport sotto la
shell: canvas centrato con contain, nome su una riga con ellissi, badge semantico
sopra la foto, inspector con scroll indipendente. Su mobile il contenuto torna a
scorrere normalmente con toolbar sticky. Durante il caricamento della foto
seguente resta montato il workspace precedente, con comandi temporaneamente
bloccati: nessun `window.scrollTo` e nessun collasso del canvas. Il feedback di
revisione è un toast fisso che scompare dopo quattro secondi.

Il viewer è un dialogo che copre il viewport, usa la preview firmata come modalità
iniziale e la identifica come anteprima. Offre Adatta/reset, zoom con percentuale
riferita ai pixel della sorgente (vedi contratto 1.6 sotto), pan
con mouse o touch vincolato ai bordi, precedente/successiva anche con frecce,
chiusura tramite pulsante o Escape e ripristino del focus. Una nuova fotografia
resetta zoom e pan; errori delle preview non vengono sostituiti con contenuti
inventati. Nessuna nuova dipendenza o chiamata AI.

Ritaglio/esportazione PNG valutati e non inclusi: il contratto attuale garantisce
la visualizzazione delle preview firmate in img, non l'accesso canvas con CORS
necessario all'esportazione. Non viene proposta una funzione di cui non è
possibile garantire il download; nessuna segmentazione o rimozione sfondo.

Verifiche circoscritte: 37 test nelle suite photo-viewer, manual-qa,
gallery-polish e selection-actions (HTTP simulato dichiarato), typecheck e build
superati. Controllo Playwright sul build statico e API reali, sola lettura:
toolbar contestuale, viewport 1440×900 e 1024×700 senza scroll pagina, canvas
stabile durante navigazione, inspector indipendente, mobile 390×844 e viewer
zoom/pan/reset/navigazione/Escape/chiusura. Script `e2e/workspace-ui.js`, credenziali
iniettate solo tramite file temporaneo; richieste analyze bloccate preventivamente,
zero tentativi rilevati. Nessun nuovo audit Axe, screenshot esteso o mutazione
del catalogo durante questo controllo browser.

## Photo Viewer — originali, contratto 1.6

Anteprima rimane la modalità iniziale e viene ripristinata al cambio foto.
Originale è caricato solo dopo selezione esplicita tramite GET
`/assets/:id/original`, HttpClient blob e intercettore JWT esistente, senza usare
URL firmati o JWT in img src. Un Blob URL temporaneo alimenta il viewer; tornando
all'anteprima, cambiando foto, chiudendo o distruggendo il componente la richiesta
viene annullata e il Blob URL revocato. Nessun originale viene persistito nel client.
Errori di rete/sessione/file mancante sono mostrati con possibilità di riprovare;
un annullamento non produce un falso errore di connessione.

Scarica originale usa i byte della stessa risposta (riusati se già caricati nel
viewer), con nome `filename*` UTF-8 prioritario rispetto al fallback ASCII di
Content-Disposition. Il download ha un URL separato, revocato dopo l'avvio o
alla distruzione. La modalità visualizzata non cambia scaricando dalla preview.

Adatta calcola il rapporto tra pixel decodificati e spazio disponibile; 1:1 è
un pixel dell'immagine per pixel CSS e mostra 100%. La percentuale è riferita
alla sorgente effettiva, quindi 100% in Anteprima riguarda la preview, non
l'originale. Zoom e pan sono limitati ai bordi e si azzerano al cambio sorgente,
foto o dimensioni del viewer. Non viene effettuata alcuna modifica dei file.

Verifiche di questa fase: 23 test mirati (photo-viewer, original-viewer, manual-qa),
con HTTP simulato esplicito, typecheck e build. Copertura di JWT/blob, caricamento
su richiesta, annullamento, revoca, errori/retry, download e nome Unicode,
Adatta/1:1 e navigazione. Nessuna chiamata AI o modifica backend.

## Rifiniture zoom, tastiera e paginazione

Zoom +/− mantiene il punto della fotografia sotto il centro del viewport anche
 dopo il pan: la traslazione viene scalata proporzionalmente e vincolata ai bordi.
Adatta e 1:1 hanno stato premuto accessibile ed evidenziazione esclusiva; gli
altri ingrandimenti non attivano nessuno dei due. I pulsanti non selezionano testo,
senza rimuovere il focus visibile.

Il viewer gestisce ArrowLeft/ArrowRight sui propri controlli sia in Anteprima
sia in Originale, impedisce il comportamento predefinito e ferma la propagazione;
il dettaglio non riceve quindi una seconda navigazione. Nei campi editabili e
nei dialoghi di modifica rimangono le eccezioni. Anche ai confini dell'elenco le
frecce non avviano scroll della pagina.

Precedente/Successiva nella libreria impostano un intento di scroll esplicito:
solo dopo la risposta e il rendering viene focalizzata la nuova griglia e portata
in vista. Ricerca, tag, stato, quantità e reset cancellano l'intento; tornando dal
dettaglio resta attivo il ripristino della posizione salvata. Eventuali frame
pendenti sono cancellati alla distruzione del componente.

Verifica: 40 test mirati nelle suite photo-viewer, original-viewer, manual-qa e
gallery-polish (HTTP simulato), build superata; nessun intervento backend.

## Guida rapida, menu Aiuto e tastiera nel viewer

- **Guida rapida**: cinque passaggi in popover non modali sugli elementi reali della
  libreria (upload, analisi AI e metadati, ricerca e filtri, Review Workspace,
  selezione ed export). Si apre al primo accesso alla libreria e si riapre dal menu
  Aiuto; Salta, Termina ed Esc salvano solo la preferenza di completamento
  (`icon.onboarding.completed` in localStorage, per browser).
- **Menu Aiuto** nella barra superiore: Guida rapida, Scorciatoie da tastiera e
  Informazioni (formati, limite di upload letto dalla configurazione, limiti di export),
  mostrate nel pannello stesso, senza pagine aggiuntive.
- **Tastiera nel viewer**: ArrowLeft/ArrowRight funzionano a viewer aperto anche quando
  il focus è sul documento (un controllo disabilitato durante il caricamento cede il
  focus al dialog e lo riprende quando torna attivo), dopo zoom, pan, Adatta, 1:1 e
  cambio Anteprima/Originale. Una sola navigazione per pressione: il viewer ferma la
  propagazione verso il dettaglio.

Codice in `features/assets/onboarding-tour.ts`, `help-menu.ts` e `photo-viewer.ts`,
con test dedicati.
