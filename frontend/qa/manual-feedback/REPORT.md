# ICON — completamento dal collaudo manuale

29 novembre 2026. Frontend Angular, contratto REST v1.5. Identità visiva esistente
preservata: superfici morbide, palette neutra, fotografia centrale, SVG coerenti.
Nessuna modifica a `backend/`, nessun commit, push o deploy. Le modifiche backend
già presenti nella working tree appartengono al lavoro preesistente.

## Comportamenti completati

- **Cartelle:** selettore directory e drop ricorsivo, comprese sottocartelle e
  cartelle vuote. Lettura di tutti i batch del filesystem; i file entrano nella
  coda esistente con concorrenza upload 2 e validazioni individuali. Il percorso
  relativo è locale alla coda; non vengono creati album o cartelle sul server.
  Un errore di lettura è comunicato come problema locale e non interrompe gli
  altri file. JPEG/PNG e limite predefinito 25 MiB invariati; HEIC resta escluso.
- **Coda:** barra individuale mantenuta per ogni file, progresso XHR reale,
  check SVG verde per 201, croce rossa per rifiuto, orologio per attesa/elaborazione.
  Upload e analisi AI restano fasi distinte. Riepilogo successi/errori immediato,
  filtro dei problematici e pannello riducibile nel flusso della pagina. Il
  trasferimento pondera i byte non rifiutati: 100% non viene presentato come
  successo dell'intero lotto, né come completamento AI.
- **Revisione:** toolbar raggruppata e sticky con libreria, precedente/successiva,
  posizione, approva/scarta/da rivedere e gestione foto. Navigazione con frecce
  anche ai confini di pagina; nessuna intercettazione nei campi, dialoghi o
  controlli con interazione propria. Filtri e quantità restano nell'URL;
  selezione e scroll della libreria vengono conservati durante la sessione.
  Una foto uscita dai filtri viene indicata come “Fuori dai risultati”, senza un
  indice inventato. Badge condivisi tra galleria e dettaglio con testo e SVG,
  oltre ai colori verde/rosso/ambra.
- **Rinomina:** dialogo nativo accessibile, icona matita, validazione locale e
  autorevolezza degli errori server. PATCH `/assets/:id/name` aggiorna
  `displayName`; `originalName` resta immutabile e leggibile nei metadati.
- **Eliminazione:** icona cestino, avviso di irreversibilità e conferma esplicita.
  Solo dopo DELETE 204 vengono rimossi riferimenti da selezione, coda e contesto;
  elenco/conteggio vengono riletti. Si apre la foto seguente o la libreria.
  L'annullamento non invia richieste; 409 durante analisi mantiene la fotografia.
- **Profilo:** rimossa l'etichetta “Operatore demo”; controllo Profilo discreto,
  autenticazione e logout invariati. Il menu si chiude anche cliccando fuori.

## Verifiche eseguite

Build statico servito dal proxy locale su `127.0.0.1:4301`, backend reale su 3000.
Il proxy di collaudo ora inoltra DELETE; una prima prova aveva evidenziato il
metodo mancante nel solo helper locale, corretto prima del collaudo conclusivo.
Playwright CLI con Chromium e Axe locale; nessuna telemetria aggiunta.

| Verifica | Esito |
|---|---|
| `npm run typecheck` | Superato |
| `npm test` | 63 test, 8 file, tutti superati |
| `npm run build` | Superato, nessun avviso di budget |
| Suite `--manual-qa` | 46 record, tutti superati |
| Regressione `--polish` | 45 record, tutti superati |
| Axe | 15 audit, 0 violazioni, 0 verifiche incomplete |
| Responsive | 25 controlli a 320/390/768/1280/1920 px, nessun overflow orizzontale |

La suite principale usa **directory native reali**: `setInputFiles` sul controllo
`webkitdirectory` e drop OS di una cartella tramite CDP `Input.dispatchDragEvent`.
Non simula FileSystemEntry nel browser. Tre immagini sintetiche pubbliche e due
file invalidi producono rispettivamente tre 201 e due 415 reali. Osservati eventi
XHR di progresso, indicatori SVG, riepilogo misto e filtro dei due rifiutati;
nessun errore di connessione per il drop della directory.

Verificati PATCH di revisione, ArrowRight/ArrowLeft tra pagine con q e limit,
toolbar raggiungibile durante scroll desktop e mobile, esclusione delle frecce
durante scrittura/dialogo. Rinomina persistita sul backend con estensione aggiunta
dal server e nome originale invariato. Ritorno alla galleria con selezione e
scroll ripristinati (89 px salvati, 89 px ripristinati). DELETE reale 204 con
passaggio alla fotografia seguente, rimozione dalla selezione e ritorno alla
libreria dopo l'ultima foto filtrata. Tutte e tre le fixture create sono state
eliminate tramite UI; nessuna fotografia estranea al prefisso di prova eliminata.

La regressione verifica ricerca con debounce di 300 ms e una sola richiesta durante
la digitazione, stato/quantità immediati, densità indipendente, selezione esplicita
tra pagine, tastiera/dialoghi, rete offline e recupero, favicon. Sette export CSV
autenticati reali: archivio 66, filtrati 3, selezionati 2, ultime N 2,
approvate 8, da rivedere 54, scartate 4. Questi conteggi descrivono il catalogo al
momento del test, non dati fissi dell'applicazione.

**Quota AI:** due richieste automatiche sono intercettate prima del backend con
`503 AI_SUSPENDED` e `Retry-After: 3600`. È fault injection dichiarata, limitata
all'analisi per non consumare quote. Zero chiamate ai provider, nessun successo
AI simulato; upload, elenco, media, revisione, rinomina, eliminazione e CSV usano
il backend reale. La regressione non tenta alcuna analisi.

I test unitari dichiarano HTTP e filesystem simulati. Coprono anche directory con
101 file, lettura parziale con errore di permessi, conflitto 409, dialoghi,
scorciatoie e risposte tardive. Per gli audit della coda tutte le righe sono
temporaneamente espanse, così Axe può misurare anche il contrasto delle righe
fuori vista; il layout effettivo viene ripristinato prima delle interazioni e
degli screenshot. La resa e lo scroll del pannello sono verificati separatamente.
Gli altri audit usano il layout effettivo.

Limiti del collaudo: Chromium desktop e viewport mobile; non sono prove su
iPhone fisico, Safari/Firefox o una certificazione con screen reader.

## Evidenze e ripetibilità

- [Log unitari](unit-tests.txt), [typecheck](typecheck.txt), [build](build.txt).
- [Risultati del feedback manuale](manual-qa-result.txt).
- [Risultati della regressione](regression/polish-result.txt).
- [Istruzioni e generazione delle fixture](../../DEPLOY.md#collaudo-del-feedback-manuale-contratto-15).
- Script: `e2e/manual-qa.js`, `e2e/create-folder-fixtures.mjs`, `e2e/polish-ui.js`.

La lettura continua fino al batch vuoto segue il comportamento documentato di
[FileSystemDirectoryReader.readEntries](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemDirectoryReader/readEntries).
La verifica del drop nativo usa
[Chromium Input.dispatchDragEvent](https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-dispatchDragEvent).

## Schermate finali

| Schermata | Desktop | Mobile |
|---|---|---|
| Galleria | [Apri](regression/gallery-desktop.png) | [Apri](regression/gallery-mobile.png) |
| Caricamenti con successi e rifiuti | [Apri](upload-desktop.png) | [Apri](upload-mobile.png) |
| Revisione fotografica | [Apri](review-desktop.png) | [Apri](review-mobile.png) |
| Toolbar durante scroll | [Apri](review-sticky-desktop.png) | [Apri](review-sticky-mobile.png) |
| Export CSV | [Apri](regression/export-desktop.png) | [Apri](regression/export-mobile.png) |

[Dialogo di rinomina](rename-desktop.png) · [Conferma di eliminazione](delete-mobile.png).
