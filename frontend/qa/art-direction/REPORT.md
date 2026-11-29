# ICON — UI/UX e art direction

28 novembre 2026. Intervento solo frontend. Nessun commit, push, acquisto o modifica
backend. Nessuna richiesta di analisi inviata ai provider durante questo collaudo.

## Direzione artistica e nuova composizione

I riferimenti allegati sono stati usati come direzione compositiva, non come asset
pubblicabili: nessun marchio Apple/Yeezy, fotografia o codice copiato.

- **Login:** una superficie tipografica dedicata a ICON occupa la parte principale
  del desktop; il form ha una colonna distinta e misurata. Su mobile rimangono marchio,
  accesso e diagnostica, senza comprimere una composizione desktop nel telefono.
- **AppShell:** barra orizzontale al posto della sidebar larga. Il centro della
  pagina torna alle immagini, con navigazione reale verso la libreria e logout.
- **Galleria:** titolo monumentale ma area operativa più breve, dropzone espandibile,
  ricerca e filtri allineati, viste Ampia/Compatta. La vista compatta porta a cinque
  colonne sui desktop grandi; tablet e telefono mantengono due e una colonna.
- **Caricamento:** la dropzone si apre anche al trascinamento. La coda è un pannello
  flottante riducibile, con esito per file e separazione fra trasferimento,
  elaborazione server e analisi AI. Chiuderne gli esiti non elimina fotografie.
- **Dettaglio:** canvas neutro dominante, preview contain, inspector bianco separato,
  metadati in righe leggibili, tag azionabili e revisione raccolta in un'area dedicata.
  Navigazione precedente/successiva e filtri conservati rimangono operativi.
- **Feedback:** skeleton di griglia, ingresso tipografico breve, risposta hover/press
  dei controlli e lieve ingrandimento delle immagini. Nessun carosello, falso contatore,
  sezione priva di funzione o animazione continua. Movimento ridotto rispettato.

Palette: #f2f2ee (ambiente), #ffffff (controlli/inspector), #dedfd9 (login),
#242522 (testo), #686a63 (secondario). Font locali Helvetica Neue/Helvetica/Arial:
nessun caricamento di font o fotografie esterne. Le didascalie operative dei file,
i metadati e i contatti non sono stati rimossi per seguire un modello generico.

Skill utilizzate: frontend-design, design-taste-frontend, web-design-guidelines e
Playwright CLI. Dalla taste skill sono stati selezionati allineamenti, gerarchia,
misura e motion. Il suo gate per landing page con sezioni a schermo intero non è
stato applicato né dichiarato superato: contrasterebbe con il brief del DAM e con
le istruzioni AGENTS che danno precedenza alle funzioni operative e alle didascalie.
Criteri di accessibilità: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md).

## Nuovo contratto AI

`AI_SUSPENDED`, `AI_RATE_LIMITED` e il rate limit per utente mettono in pausa soltanto
la coda AI. Si legge Retry-After in secondi, si attende il tempo richiesto e si
riprende lo stesso asset; ulteriori sospensioni possono estendere l'attesa. Header
mancante/invalido: 60 secondi; zero: almeno un secondo. Nessun ciclo immediato.

Gli upload proseguono, le fotografie restano consultabili e la revisione non cambia.
La UI mostra l'ora prevista di ripresa. L'asset sospeso non viene presentato come
fallito o in elaborazione sul server: il client espone separatamente l'attesa.
Logout/scadenza annullano i timer. AI_UNAVAILABLE mantiene lo stop per sessione e
annulla una pausa temporanea eventualmente già attiva.

Le analisi sono ancora automatiche per gli upload normali e limitate a due richieste;
nel collaudo odierno ogni rotta `/analyze` era preventivamente bloccata dal browser
per rispettare il vincolo nessun costo. Non è stata cambiata la configurazione dei
provider e non sono state provocate quote esaurite sul servizio reale.

## Verifiche finali

| Controllo | Esito |
|---|---|
| Typecheck Angular | PASS |
| Test automatici | PASS, 36 test in 6 file |
| Build production | PASS senza warning di budget; initial 282,54 kB, trasferimento stimato 77,77 kB |
| Axe WCAG 2 A/AA e 2.1 AA | 0 violazioni, 0 verifiche incomplete sulle 7 schermate controllate |
| Responsive browser reale | Galleria e dettaglio: PASS a 320, 390, 768, 1280 e 1920 px |
| Controlli di densità | Ampia/Compatta azionati nel browser, schermata compatta prodotta |
| Drag & drop preventivo | File sintetico oltre il limite rifiutato localmente: 0 richieste upload |
| Coda | Riduzione, espansione e chiusura esiti verificati nel browser |
| API reali | Login, lista, media firmati, metadati, risultati AI già persistiti e dettaglio letti da NestJS reale |
| Consumo AI del collaudo | 0 richieste ai provider; 0 richieste /analyze tentate |
| Git diff --check | PASS |

I due nuovi test verificano attesa esatta Retry-After, ripresa dell'asset, upload
che prosegue durante sospensione AI, estensione della pausa e cancellazione al logout.
Gli eventi upload e le risposte di sospensione sono HTTP simulato dichiarato nei
test unitari; non sono stati presentati come un nuovo collaudo dei provider reali.

Il browser ha utilizzato il build statico su porta 4300 e il backend effettivo.
Le immagini sono le fixture sintetiche qa-verified già presenti nel catalogo:
nessun nuovo asset valido caricato e nessuna fotografia riservata inviata a terzi.
Gli stati COMPLETED e i relativi tag/descrizioni nelle schermate provengono da
risultati già salvati dal backend, non da dati generati dal frontend o dal test.

Il controllo iniziale ha rilevato un contrasto transitorio durante la dissolvenza
del logo: sostituita con un ingresso senza variazione di opacità. L'audit finale
è passato. Le schermate finali sono state ispezionate visivamente.

Limiti: nessun nuovo collaudo di inferenza AI o consumo quota, nessun test odierno
con trasferimento valido aggiuntivo, nessun test su Safari/Firefox o dispositivi
fisici, nessun collaudo con screen reader. I controlli automatici non sono una
certificazione di accessibilità. Il comportamento 429 upload preesistente è
preservato e continua a essere coperto dai test automatici.

## Schermate per revisione

| Area | Desktop | Tablet / mobile |
|---|---|---|
| Identità e login | [Login desktop](login-desktop.png) | [Login mobile](login-mobile.png) |
| Libreria | [Ampia](gallery-desktop.png), [compatta](gallery-compact.png) | [Tablet](gallery-tablet.png), [mobile](gallery-mobile.png), [panoramica](gallery-mobile-overview.png) |
| Dettaglio | [Canvas e inspector](detail-desktop.png) | [Tablet](detail-tablet.png), [preview mobile](detail-mobile.png), [metadati](detail-mobile-metadata.png), [AI e revisione](detail-mobile-ai.png) |
| Upload | [Dropzone](upload-area.png), [coda con errore preventivo](upload-queue.png) | Responsive verificato, nessun progresso inventato in screenshot |

[Risultato grezzo dell'audit e dei controlli browser](accessibility.txt).

Per ripetere il controllo senza chiamate AI, usare `scripts/e2e-real.py --audit`
come descritto in [DEPLOY.md](../../DEPLOY.md), su un prefisso con tre fixture di
test già presenti. L'audit ora include il blocco preventivo delle analisi.
