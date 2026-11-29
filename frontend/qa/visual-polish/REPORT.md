# ICON — UI/UX e visual polish

29 novembre 2026 · frontend Angular · contratto REST `docs/API.md` **1.4**.

Implementazione completata nel frontend. Nessuna modifica a `backend/`, nessun commit,
push, deploy o servizio aggiunto. Le modifiche backend e documentali già presenti
nel workspace sono state preservate.

## Interfaccia e comportamento

- Superfici neutre `#f5f5f7` / bianco, testo `#1d1d1f`, bordi sottili, raggi
  differenziati e ombre leggere. Font di sistema locale, nessun font remoto.
  Identità ICON mantenuta nel login e nella shell; favicon SVG dedicato.
- Fotografie in primo piano: galleria ampia/compatta, desktop 3/5 colonne e mobile
  2/3 colonne. La densità resta distinta dai risultati per pagina e viene mantenuta
  durante la navigazione della sessione. Thumbnail lazy e `content-visibility`;
  nessun caricamento dell'intero archivio per visualizzarlo o esportarlo.
- Ricerca e tag automatici con **300 ms di debounce**. Le richieste superate vengono
  annullate subito, anche durante l'attesa del debounce. Stato e quantità sono
  immediati; filtri e pagina nell'URL, pagina riportata a 1. Rimosso Applica filtri.
- Controlli disclosure/radio con semantica nativa, etichette, Escape e ritorno del
  focus. Quantità 12/24/36/48 con miniature della disposizione. Densità tramite
  controllo segmentato e icone SVG della stessa famiglia.
- Selezione esplicita fino a **1.000 ID**, conservata tra pagine, filtri e dettaglio.
  Seleziona pagina agisce solo sugli elementi visibili. Contatore e deselezione;
  nessuna inclusione implicita dei nuovi risultati. Il checkbox viene ripristinato
  anche se il limite impedisce una nuova selezione. Logout/scadenza svuotano lo stato.
- Esporta apre un dialogo: archivio, risultati filtrati, selezione, ultime N oppure
  uno dei tre stati di revisione. GET per filtri/latest, POST `{ ids }` per selezioni.
  Mai `page`/`limit` nell'export. Download con Bearer, filename dal server,
  `X-Export-Count` e avviso per eventuali ID omessi. Nessuna ricostruzione client del CSV.
- CTA di caricamento principale e dropzone sempre visibili. Coda nel flusso della
  pagina, riducibile, con errori individuali e riepilogo ponderato sui byte dei file
  non falliti. Progresso ignoto indeterminato; trasferimento al 100%, risposta 201
  e analisi AI restano fasi distinte. Gli errori vengono contati separatamente.
- Inspector con immagine contain, navigazione, nomi lunghi, tag a capo e stato di
  revisione attivo riconoscibile. Date EXIF civili senza conversioni di fuso orario.
  Stati vuoti, caricamento, errore e recupero espliciti. Motion breve con rispetto
  di `prefers-reduced-motion`.
- Conservate le code separate upload/AI, la gestione 429 upload e la sospensione AI
  `AI_SUSPENDED` / `AI_RATE_LIMITED` con Retry-After. La sospensione AI non blocca
  caricamento, consultazione o revisione. Non è stato aggiunto un editor di tag o
  descrizione: il contratto non espone un endpoint di modifica manuale.

## Test automatici e build

| Verifica | Risultato |
|---|---|
| `npm test` | **50/50 PASS**, 7 file |
| `npm run typecheck` | **PASS**, `ngc --noEmit` |
| `npm run build` | **PASS**, nessun warning di budget |
| `git diff --check -- frontend` | **PASS** |
| Build statico effettivamente collaudato | `dist/icon/browser`, servito sulla porta 4300 con proxy API reale |
| Bundle iniziale | 287,64 kB; trasferimento stimato 79,20 kB |

| File di test | Test passati |
|---|---:|
| `app.spec.ts` | 1 |
| `core/auth/auth.spec.ts` | 13 |
| `features/health/health-page.spec.ts` | 2 |
| `features/assets/assets.spec.ts` | 9 |
| `features/assets/analysis.service.spec.ts` | 11 |
| `shared/ai-status.spec.ts` | 1 |
| `features/assets/gallery-polish.spec.ts` | 13 |

I test unitari dichiarano **HTTP simulato**. Coprono tra l'altro concorrenza,
429 e ripresa dello stesso file, sospensione AI e Retry-After, logout, EXIF nel
cambio DST, URL firmati invariati, debounce/annullamento, reset della pagina,
selezioni/limite e formato delle sette richieste CSV. Il riepilogo upload viene
verificato con file di peso diverso e avanzamento ignoto, senza equiparare 100% a 201.

## Browser con backend reale

Chromium tramite Playwright CLI, sul build di produzione. La suite principale
restituisce **44 record**: 16 verifiche funzionali, 20 controlli responsive e 8 audit
Axe. Tutti passati. [Risultati completi](polish-result.txt).

Verificati login, digitazione continua con una sola richiesta al termine del
burst, URL e reset pagina, stato immediato, tutte le quantità, tastiera dei
controlli, selezione su due pagine e ritorno alla precedente, deselezione,
selezione pagina, dialogo senza download immediato, Tab/Shift+Tab/Escape e ritorno
al pulsante di apertura. Per il test tra pagine è usato un deep link `limit=1`,
valore previsto dal contratto 1–100, così bastano tre fixture non riservate.

| CSV reale | Metodo | Righe al momento del collaudo |
|---|---|---:|
| Intero archivio | GET | 47 |
| Risultati filtrati | GET | 3 |
| Selezionate su pagine diverse | POST | 2 |
| Ultime N, N=2 | GET | 2 |
| Approvate | GET | 6 |
| Da rivedere | GET | 40 |
| Scartate | GET | 1 |

Per ogni modalità: risposta 200, MIME CSV, filename server e download riuscito;
parametri/body controllati contro il contratto. N non valido e selezione vuota
non generano richieste. I conteggi fotografano l'archivio prima dell'upload
successivo e possono variare.

Verificati inoltre il rigetto locale del file da 25 MiB + 1 byte (**zero POST**),
coda riducibile senza overlay, indipendenza densità/quantità, preview firmata
reale, risultati AI già persistiti, empty state, rete realmente offline e
recupero, favicon SVG. Nessun risultato AI è stato inventato.

### Upload multiplo reale senza consumo AI

[Suite e risultati](upload-safe-result.txt): **3 verifiche PASS** aggiuntive.

- Due immagini sintetiche non riservate, JPEG e PNG: **201 e 201** dal backend reale.
- Un file di testo invalido: **415**, senza interrompere gli altri file.
- **3 eventi di progresso XHR** osservati; riepilogo finale 100%, due caricate e
  una non caricata. Il pannello distingue esplicitamente i messaggi AI.
- Le due analisi automatiche sono state tentate dal frontend e **bloccate nel
  browser prima del backend**. È un'iniezione di errore dichiarata solo per l'AI:
  upload, salvataggio, risposte e media sono reali. Non viene simulata un'analisi
  riuscita e non vengono consumate quote dei provider.
- Restano nel catalogo **due asset di test** con prefisso
  `qa-polish-transfer-1795908765135`. Nessun asset esistente è stato eliminato.

La suite principale non tenta analisi. Le nuove inferenze, il retry verso un
provider reale e le risposte reali 429/503 non sono stati provocati durante questo
passaggio: i relativi comportamenti sono coperti da test HTTP simulati, per evitare
consumi inutili o saturazione del backend.

## Accessibilità e responsive

**Axe WCAG 2 A/AA e 2.1 AA:** otto schermate (login, galleria, dettaglio e dialogo,
ognuna desktop/mobile), **0 violazioni e 0 verifiche incomplete**.

**20 controlli di larghezza:** galleria ampia, compatta, dettaglio e dialogo a
320, 390, 768, 1280 e 1920 px, tutti senza overflow orizzontale. Verificati focus
visibile, controlli semantici, etichette, selezione e navigazione da tastiera.
Corretti il nome accessibile dell'input file mobile, il ciclo di focus del dialogo
ed il suo livello di sovrapposizione esplicito.

La revisione segue le [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md)
e le skill frontend-design / design-taste-frontend, applicate selettivamente al
DAM secondo AGENTS.md. Non è stato applicato il gate marketing con hero a schermo
intero: le fotografie e gli strumenti operativi hanno la precedenza.

Non è una certificazione di accessibilità: non sono stati collaudati screen reader,
Safari/Firefox o dispositivi fisici. La build è pronta per hosting statico con
configurazione API/CORS e rewrite SPA descritti in [DEPLOY.md](../../DEPLOY.md);
nessun deploy è stato eseguito.

## Schermate per revisione visiva

| Schermata | Desktop | Mobile |
|---|---|---|
| Login | [Desktop](login-desktop.png) | [Mobile](login-mobile.png) |
| Galleria | [Ampia](gallery-desktop.png), [Compatta](gallery-compact.png) | [Panoramica](gallery-mobile-overview.png), [Compatta](gallery-mobile.png) |
| Esportazione | [Dialogo](export-desktop.png) | [Dialogo](export-mobile.png), [Quantità](page-quantity-mobile.png) |
| Dettaglio | [Inspector](detail-desktop.png) | [Fotografia](detail-mobile.png), [Metadati e AI](detail-mobile-inspector.png) |
| Upload reale | [Coda e risultati](upload-real-desktop.png) | Dropzone visibile nella panoramica galleria |
| Feedback | [File troppo grande](upload-queue.png) | [Empty](empty-mobile.png), [Errore di rete](network-error-mobile.png) |

Disponibili anche [galleria tablet](gallery-tablet.png),
[dettaglio tablet](detail-tablet.png) ed [export tablet](export-tablet.png).
Le immagini nelle schermate sono fixture sintetiche di collaudo, non materiale
riservato o fotografie attribuite a clienti.
