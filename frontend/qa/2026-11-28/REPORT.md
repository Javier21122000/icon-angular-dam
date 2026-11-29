# ICON — resoconto frontend, 28 novembre 2026

Interfaccia integrata con API v1.1 e build statica pronta. Backend non modificato,
nessun commit, push o deploy. Restano modifiche backend di Claude nel workspace:
non sono parte di questo intervento.

**Limite esterno confermato:** tutte le analisi del collaudo reale hanno risposto
HTTP 503 `AI_NO_COMPATIBLE_PROVIDER`. Il frontend mostra l'errore, mantiene la
fotografia e consente di riprovare dopo la correzione della configurazione.
Non è stato simulato un successo AI nel browser e non sono state modificate chiavi,
modello o policy di privacy. Tag e descrizioni generati con successo sono coperti
solo dai test HTTP esplicitamente simulati. AI_UNAVAILABLE e stop per sessione sono
anch'essi verificati unitariamente, non provocando modifiche alla configurazione reale.

## Funzioni completate

- Analisi automatica dopo 201, coda dedicata di massimo 2 richieste, deduplicazione
  per fotografia e timeout 120 secondi. Upload e revisione indipendenti dall'AI.
- Stati AI, risultati, tag con collegamento al filtro e descrizione nella scheda.
  Retry degli errori, recupero dello stato persistito e protezione dalle risposte
  tardive. Nessuna sovrascrittura forzata di un'analisi completata.
- CSV autenticato, filtri q/tag/status applicati senza page/limit, blob originale e
  filename server. Nessun token in URL o localStorage/sessionStorage/cookie.
- Controllo peso prima dell'invio tramite MAX_UPLOAD_BYTES pubblico di build.
  Default 26214400 byte, verificato uguale al limite locale backend; non esiste
  un endpoint v1.1 per recuperarlo dinamicamente. Gli altri vincoli restano server-side.
- Preservata l'identità visiva: gesso/grafite, font locali, SCSS e controlli coerenti.
  Nessun redesign estraneo, font remoto, effetto 3D o controllo simulato.

## Revisione UX/UI e accessibilità

Criteri applicati: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), subordinati a progetto e contratto ICON.

| Area | Correzione e verifica |
|---|---|
| Shell | Contenitori min-width:0, griglia mobile con minmax(0,1fr), navigazione desktop correttamente nascosta su mobile, logout leggibile anche in hover |
| Galleria | Paginazione server, 12/24/48 per pagina, filtri nell'URL, lazy media e content-visibility per card fuori schermo; nessuna lista illimitata |
| Card | Collegamenti semantici apribili con tastiera, niente pulsanti annidati nei link; refresh anteprime esterno e focus evidente |
| Dettaglio | Canvas contain, EXIF e data di upload distinti, precedente/successiva nella pagina, tag utili per la ricerca, review reversibile |
| Coda | Regione scrollabile e raggiungibile con tastiera; esiti per file conservati, progressi reali, errore AI distinto dal trasferimento |
| Tipografia | Gerarchia coerente, contenuti lunghi a capo, numeri tabulari, niente testo di errore oltre lo schermo |
| Errori | Empty filtrato, loading, rete offline, retry, asset inesistente e problema provider reali; nessun risultato fittizio |
| Accessibilità | Label, focus visibile, primo campo invalido focalizzato, skip link, focus dopo cambio pagina, live status, movimento ridotto e alternativa al drag & drop |
| Sessione | Logout e scadenza cancellano le code; avviso browser in caso di chiusura con upload/analisi ancora pendenti |

L'audit finale ha trovato e corretto un overflow dopo il caricamento del messaggio
AI completo, oltre a una regola mobile della shell che lasciava spazio alla
navigazione desktop. Ricontrollati sia il dettaglio sia la galleria a 320, 390,
768, 1280 e 1920 px: nessun overflow orizzontale, anche dopo lo scorrimento.

## Risultati finali dei controlli

| Controllo | Risultato |
|---|---|
| Typecheck Angular | PASS, `npm run typecheck` |
| Unit test | PASS, 34 test in 6 file |
| Build production | PASS, nessun superamento budget; initial 282,18 kB, trasferimento stimato 77,66 kB |
| Suite Chromium, backend reale, build statica | PASS, 30 verifiche funzionali; nessun mock API |
| Responsive finale | PASS, galleria e dettaglio a 320/390/768/1280/1920 px |
| Axe 4.14.1, WCAG 2 A/AA e 2.1 AA | 0 violazioni, 0 verifiche incomplete nelle 7 schermate sottoposte al controllo |
| Git diff --check | PASS |
| npm audit durante installazione dev axe-core | 0 vulnerabilità segnalate |

I controlli automatici non costituiscono una certificazione di accessibilità.
Non eseguiti test con screen reader, Safari, Firefox o su dispositivi fisici.

### Test unitari: dettaglio

| File | Test | Copertura |
|---|---:|---|
| app.spec.ts | 1 | Router outlet |
| core/auth/auth.spec.ts | 13 | Form, token, guard, logout/scadenza, 401, race, timeout, redirect e isolamento Bearer |
| features/health/health-page.spec.ts | 2 | Successo e recupero errore health |
| features/assets/assets.spec.ts | 8 | Concorrenza upload, errori, 429/Retry-After, logout in pausa, contratto filtri/stati, EXIF e URL firmati |
| shared/ai-status.spec.ts | 1 | Stati AI distinti dalla revisione |
| features/assets/analysis.service.spec.ts | 9 | Concorrenza/deduplica AI, upload→analisi, limite bytes inclusivo, retry, unavailable, 409, timeout/logout, risposte tardive, freschezza risultati e CSV autenticato |

### Browser reale: flussi verificati

Suite eseguita su `http://127.0.0.1:4300`, servendo `dist/icon/browser` con proxy
locale alle API NestJS effettive. Si tratta del build statico, non del dev server.

- Guard anonima e login reale; focus sul primo campo invalido.
- Batch finale di 3 JPEG sintetici validi, un file invalido e un file oltre il limite.
  3 successi upload, 2 errori per file; progressi XHR misurati, nessuna animazione fittizia.
- Analisi automatica con concorrenza massima osservata 2. Tre risposte automatiche
  e un retry manuale: tutte 503 AI_NO_COMPATIBLE_PROVIDER. La foto resta salvata.
- Thumbnail e preview firmate visibili; media senza Bearer 200 e firma alterata 403.
- Ora EXIF `2025-03-30T02:30:00` mostrata esattamente come `30/03/2025 02:30:00`.
- Navigazione fra fotografie della pagina, revisione indipendente e stato approvato
  riletto in galleria. Filtri persistenti e pagina 2.
- Download CSV con Bearer verificato, filename `icon-export-2026-11-28.csv`, dati
  e stato filtrati corretti, nessuna paginazione passata all'export.
- Empty filtrato, apertura card con Enter, errore di rete realmente provocato con
  browser offline e successivo recupero; 404 reale e schermata asset non disponibile.
- Fallback SPA sulle rotte profonde; logout e accesso nuovamente negato alla libreria.
- Nessuna eccezione JavaScript di pagina. Gli errori HTTP attesi non sono successi AI.

Risultati grezzi: [E2E](e2e-result.txt), [audit e misure responsive](accessibility.txt).
I primi tentativi E2E hanno avuto errori di sincronizzazione delle attese e di lettura
`innerText` su card fuori viewport: corretti nel test aspettando le risposte effettive
e usando textContent dove serve. I log intermedi restano distinti dal risultato
finale: [primo tentativo statico](e2e-first-static-attempt.txt), [tentativo precedente](e2e-pre-final-attempt.txt).
Le schermate finali sono state ricatturate e ispezionate dopo le correzioni responsive.

## Schermate finali

Le immagini dei prodotti sono fixture sintetiche, non fotografie del cliente e non
risultati AI. Nessuna foto riservata è stata inviata al provider.

| Schermata | Desktop | Mobile |
|---|---|---|
| Login | [1440 px](login-desktop.png) | [390 px](login-mobile.png) |
| Libreria | [1440 px](gallery-desktop.png) | [Card a 390 px](gallery-mobile.png), [panoramica](gallery-mobile-overview.png) |
| Dettaglio | [1440 px](detail-desktop.png) | [Preview](detail-mobile.png), [metadati](detail-mobile-metadata.png), [AI e revisione](detail-mobile-ai.png) |

## Deploy e ripetibilità

[DEPLOY.md](../../DEPLOY.md) descrive build, variabili pubbliche, rewrite SPA,
CORS/PUBLIC_API_URL, server smoke locale e suite E2E/audit ripetibili. Il fallback
`_redirects` è presente nell'output statico. Nessun deploy è stato eseguito.

I tentativi hanno lasciato asset sintetici con prefissi qa-v11-, qa-v112-,
qa-static-, qa-final- e qa-verified-. Nessun asset preesistente è stato cancellato.
Usare un prefisso nuovo per una nuova esecuzione del test.

Per completare il collaudo del successo AI reale serve un provider compatibile
configurato da Claude. Non sono state cambiate le restrizioni di privacy per far
passare il test.
