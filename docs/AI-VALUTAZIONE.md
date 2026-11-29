# Valutazione AI — ICON

> Registro delle verifiche reali del provider AI. Sono state usate solo immagini **sintetiche**: disegni vettoriali generati da `npm run ai:smoke` e quadrati di colore uniforme. Nessuna fotografia reale o riservata è stata inviata.

## Decisione finale (release del 29 novembre 2026)

In produzione ICON usa **solo Groq** (`qwen/qwen3.8-27b`) con **Zero Data Retention attivata** nella console Groq (Data Controls), `AI_REQUIRE_ZDR=true`, `AI_DATA_COLLECTION=deny` e **nessun fallback**. Il piano resta gratuito: la ZDR di Groq è disponibile a tutti i clienti. I modelli OpenRouter gratuiti valutati sotto non hanno endpoint ZDR e sono quindi esclusi per le fotografie riservate; il fallback resta disponibile nel codice per un eventuale modello con endpoint ZDR. Verifica in produzione con un'immagine sintetica: analisi completata, tag e descrizione coerenti ([DEPLOY.md](DEPLOY.md#6-verifiche-dopo-il-deploy-smoke-test)). Le voci seguenti sono il registro cronologico che ha portato a questa scelta.

## 29 novembre 2026 — Groq `qwen/qwen3.8-27b` e confronto con Nemotron

**Configurazione**:
- Groq, API ufficiale (`https://api.groq.com/openai/v1`), solo Groq e senza fallback, per misurare Qwen da solo;
- `GROQ_RESPONSE_FORMAT=json_schema` con `strict: true`;
- `reasoning_effort: "none"` e `reasoning_format: "hidden"`;
- `max_completion_tokens: 2048`, `AI_MAX_RETRIES=0`.

Stesse 5 scene sintetiche usate per Nemotron.

**Quote gratuite osservate negli header di Groq** (non dichiarate nella documentazione per il piano gratuito):
- **1000 richieste al giorno** (`x-ratelimit-limit-requests`);
- **8000 token al minuto** (`x-ratelimit-limit-tokens`).

Un'analisi costa circa 2.480 token (2.397 di prompt, di cui 2.048 per l'immagine, e 85–99 di output), quindi **al massimo 2 analisi al minuto**.

| # | Scena | Colore | Categoria | Sfondo | Scatto | Latenza | Esito |
|---|---|---|---|---|---|---|---|
| 1 | t-shirt beige su grigio | ✓ beige | ✓ t-shirt | ✓ grigio neutro | ✓ still life | 3,2 s | OK |
| 2 | borsa nera su bianco | ✓ nero | ✓ borsa | ✓ bianco | ✓ still life | 0,8 s | OK |
| 3 | sneaker su azzurro | ✓ bianco | ✓ sneakers | ✓ azzurro chiaro | ✓ still life | 1,0 s | OK |
| 4 | dettaglio di tessuto con bottone | — | — | — | — | — | 1° tentativo: **sospesa senza chiamare Groq** (quota token residua 2.456 < 3.062 stimati); 2° tentativo dopo la pausa: `AI_TIMEOUT` |
| 5 | abito rosso su manichino | ✓ rosso | ✓ abito | ✓ bianco | ✓ manichino | 1,9 s | OK |

**Risultato**: 4 analisi su 5, con 16 campi corretti su 16 (100%). Latenza da 0,8 a 3,2 s, mediana 1,9 s. Le immagini inviate sono 5, entro il limite fissato, e non ci sono stati 429.

**Difetto trovato e corretto**: il timeout della scena 4 è scattato dopo 168 s invece di 60, perché la connessione era rimasta appesa e l'annullamento basato solo su `AbortSignal` non era bastato. Ora la scadenza è garantita da una corsa con un timer indipendente, coperta da due test unitari. Non è stata riprovata dal vivo, per non superare le 5 immagini.

**Note qualitative su Qwen**
- Usa il vocabolario suggerito ("sneakers", "tinta unita") e sull'abito è più preciso di Nemotron ("senza maniche", corretto).
- Descrive a volte lo **stile dell'immagine** ("icona vettoriale", "illustrazione"): corretto per disegni sintetici, ma da verificare con foto reali.
- Un'invenzione: per la t-shirt cita "un primo piano del dettaglio della spalla", che non c'è.

### Confronto

| | Groq · Qwen 3.8 27B | OpenRouter · Nemotron 3.5 Super VL (free) |
|---|---|---|
| Riuscite | 4/5 (1 timeout) | 5/5 |
| Correttezza campi | 16/16 | 17/18 |
| Latenza mediana | 1,9 s | 1,9 s |
| Token di prompt per immagine | ~2.400 | ~1.460 |
| JSON Schema stretto | sì | sì |
| Quote | 1000/giorno, 8000 token/minuto (circa 2 analisi/minuto), lette dagli header | non esposte negli header |
| Condizioni sui dati | nessun addestramento; nessuna conservazione di default, salvo log fino a 30 giorni per abusi; ZDR attivabile dalla console | l'endpoint gratuito **può usare i dati per l'addestramento** (richiede `AI_DATA_COLLECTION=allow`) |

**Raccomandazione**:
- **Groq come primario**: qualità equivalente, quote note e controllabili, condizioni sui dati migliori.
- **Nemotron via OpenRouter come fallback** quando la quota al minuto di Groq è esaurita, ma solo finché si accetta `AI_DATA_COLLECTION=allow`.
- Con `deny` il fallback Nemotron viene rifiutato da OpenRouter (`AI_NO_COMPATIBLE_PROVIDER`) e resta solo Groq.

## 28 novembre 2026 (sera) — `nvidia/nemotron-3.5-super-vl:free` con reasoning disattivato

**Configurazione**:
- `AI_RESPONSE_FORMAT=json_schema` (supportato dall'endpoint Nvidia);
- `AI_DISABLE_REASONING=true` (`reasoning: { enabled: false }`, parametro supportato dall'endpoint);
- `AI_MAX_OUTPUT_TOKENS=2048`;
- `AI_REQUIRE_ZDR=false`, `AI_DATA_COLLECTION=allow`.

**Perché `allow`:**
- Con `deny` OpenRouter rifiuta la richiesta già nel routing, con *"No endpoints found matching your data policy (Free model training)"*: l'endpoint gratuito di Nvidia può usare i dati per l'addestramento.
- `allow` è stato scelto esplicitamente dal proprietario del progetto per il collaudo con immagini sintetiche.
- **Non è adatto a fotografie riservate.**

**Il problema e la soluzione:** con reasoning attivo di default e `max_tokens: 600`, il modello consumava i token nel ragionamento e restituiva output vuoti o troncati. Ora il limite è configurabile e il reasoning è disattivato: in ogni risposta i token di reasoning sono 0 e il `finish_reason` è `stop`.

| # | Scena sintetica | Colore | Categoria | Sfondo | Scatto | Latenza | Token output |
|---|---|---|---|---|---|---|---|
| 1 | t-shirt beige su grigio | ✓ beige | ✓ t-shirt | ✓ grigio neutro | ✓ still life | 1,9 s | 86 |
| 2 | borsa nera su bianco | ✓ nero | ✓ borsa | ✓ bianco | ✓ still life | 1,6 s | 76 |
| 3 | sneaker bianca, suola rossa, su azzurro | ✓ bianco | ✓ scarpe | ✓ azzurro chiaro | ✓ still life | 3,8 s | 77 |
| 4 | dettaglio di tessuto blu con bottone | ✗ beige (colore del bottone) | – bottone | – tessuto blu | ✓ dettaglio | 3,2 s | 102 |
| 5 | abito rosso su manichino, su bianco | ✓ rosso | ✓ abito | ✓ bianco | ✓ manichino | 1,2 s | 83 |

**Risultato**: 5 analisi riuscite su 5, con 17 campi corretti su 18 (94%). Latenza da 1,2 a 3,8 s, mediana 1,9 s; circa 1.460 token di prompt per immagine.

**Note qualitative**
- **Descrizioni:** in italiano, una frase, aderenti al visibile: niente marca, materiale o SKU inventati.
- **Dettaglio inventato:** nell'abito il modello aggiunge "maniche corte", che nel disegno non ci sono.
- **Scena 4:** il modello ha scelto il bottone come prodotto e ne ha riportato il colore, interpretazione plausibile per un primo piano. Il tessuto blu compare comunque nei tag.
- **Vocabolario:** segue in gran parte quello suggerito ("scarpe" invece di "sneakers"). I termini "tinta unita" e "scollo rotondo/tondo" variano leggermente tra le risposte.
- **Log diagnostico:** riporta solo modello, provider, `finish_reason`, token e latenza; nessun contenuto e nessuna immagine.

**Verdetto**: è il modello gratuito più affidabile tra quelli provati. Ha risposto a tutte le richieste senza 429, è veloce e supporta JSON Schema. Gemma 4 (26B e 31B) e `openrouter/free`, che instradava su Gemma, erano saturi per tutta la giornata.

## 28 novembre 2026 (pomeriggio) — confronto dei modelli gratuiti

**Vincoli della prova**:
- solo modelli e servizi gratuiti;
- `AI_DATA_COLLECTION=deny`, `AI_REQUIRE_ZDR=false` (collaudo con immagini sintetiche);
- nessun nuovo tentativo automatico (`AI_MAX_RETRIES=0`), 8 s tra le chiamate, stop al primo 429.

### Compatibilità dichiarata (metadati pubblici)

| Candidato | Immagini | Endpoint gratuiti | JSON | JSON Schema |
|---|---|---|---|---|
| `inclusionai/ling-3.2-flash:free` | sì | nessuno | — | — |
| `google/gemma-4-31b-it:free` | sì | Google AI Studio (prezzo 0) | sì | no |
| `nvidia/nemotron-3.5-super-vl:free` | sì | Nvidia (prezzo 0) | sì | sì |
| `openrouter/free` | sì | router: sceglie un modello gratuito compatibile a ogni richiesta | — | — |

### Chiamate reali (5 richieste in totale)

| Candidato | Esito | Latenza | Significato |
|---|---|---|---|
| `inclusionai/ling-3.2-flash:free` | `404` *"This model is unavailable for free. The paid version is available now"* | 0,6 s | **Escluso**: la variante gratuita non esiste più |
| `google/gemma-4-31b-it:free` | `429` *rate-limited upstream* (Google AI Studio) | 0,7 s | Disponibile ma saturo; prova interrotta |
| `nvidia/nemotron-3.5-super-vl:free` | `404` *"No endpoints found matching your data policy (Free model training)"* | 0,5 s | **Incompatibile con `deny`**: l'endpoint gratuito usa i dati per l'addestramento. Il vincolo non è stato allentato |
| `openrouter/free` | `429` | 0,7 s | Il router ha scelto `google/gemma-4-26b-a4b-it:free` su Google AI Studio (verificato con una richiesta diagnostica), anch'esso saturo |

### Conclusione

- Con `deny`, **l'unico provider gratuito con immagini e JSON oggi disponibile è Google AI Studio**, per Gemma 4 26B e 31B. Per tutta la giornata ha risposto `429` per saturazione a monte.
- Nessuna analisi è riuscita, quindi colori, categoria, sfondo, tipologia di scatto, descrizione e latenza di risposta utile **non sono ancora valutabili**.
- Lo smoke test (`npm run ai:smoke`) ora assegna un punteggio a ogni campo rispetto all'atteso. Va rilanciato quando il provider è disponibile, preferibilmente fuori dalle ore di punta.
- **Configurazione proposta**: `openrouter/free` in modalità JSON. Con `deny` il router usa qualsiasi modello gratuito compatibile disponibile, incluso Gemma 4 31B quando il 26B è saturo, e aggancia da solo eventuali nuovi modelli gratuiti con immagini. Il modello effettivo di ogni analisi è registrato in `ai_model` e l'output resta validato rigorosamente.

## 28 novembre 2026 (mattina) — `google/gemma-4-26b-a4b-it:free` via OpenRouter

### Compatibilità (metadati pubblici e chiamate reali)

| Aspetto | Esito | Fonte |
|---|---|---|
| Input immagini | ✓ supportato (`image`, `text`, `video`) | `GET /models/{id}/endpoints` |
| Endpoint disponibili | 1: Google AI Studio | idem |
| Modalità JSON (`response_format: json_object`) | ✓ supportata | `supported_parameters` contiene `response_format` |
| JSON Schema stretto | ✗ non supportato | manca `structured_outputs`; chiamata reale → `404 "No endpoints found that can handle the requested parameters"` |
| Zero Data Retention | ✗ nessun endpoint ZDR | `GET /endpoints/zdr` non elenca la variante `:free`; chiamata reale con `provider.zdr: true` → `404 "No endpoints found matching your data policy (Zero data retention)"` |
| `data_collection: deny` | ✓ instradamento consentito | la richiesta raggiunge il provider, che risponde 429 per capacità esaurita, non 404 di policy |

**Conclusioni sulla compatibilità**
- Il modello gratuito si usa solo con `AI_RESPONSE_FORMAT=json_object` e `AI_REQUIRE_ZDR=false`.
- Con ZDR obbligatoria la richiesta viene **rifiutata da OpenRouter**, e l'API restituisce `AI_NO_COMPATIBLE_PROVIDER` senza ripieghi. È il comportamento voluto, verificato sia con chiamate reali sia con i test automatici.
- La variante a pagamento `google/gemma-4-26b-a4b-it` ha diversi endpoint ZDR con JSON Schema: PrimeIntellect, AkashML, CoreWeave, DeepInfra e altri. Ha un costo per token; non è stata usata.

### Analisi reali

Le richieste totali sono state 18, distribuite in circa 15 minuti:
- 4 di prova del routing;
- 10 dallo smoke test, cioè 5 scene con 1 nuovo tentativo ciascuna;
- 4 di verifica successive.

| Esito | Richieste | Latenza osservata |
|---|---|---|
| `429` "temporarily rate-limited upstream" (Google AI Studio) | 14 | 0,2–1,9 s |
| `404` routing (ZDR o JSON Schema non disponibili) | 2 | 0,15–0,22 s |
| Riuscite | **0** | — |

- La variante gratuita era **satura a monte** per tutta la durata della prova, e le risposte 429 non indicavano `Retry-After`.
- Il client si è comportato come previsto: un solo nuovo tentativo con backoff, poi `AI_RATE_LIMITED`, senza martellare il provider. La foto non viene toccata.
- **Qualità dell'output non valutabile in questa sessione:** nessuna analisi è andata a buon fine.

### Prossimi passi

1. **Ripetere più tardi**: la variante gratuita si satura nelle ore di punta.
   ```bash
   cd backend
   AI_RESPONSE_FORMAT=json_object AI_REQUIRE_ZDR=false npm run ai:smoke
   ```
   Lo script usa 5 scene sintetiche con esito atteso, per un confronto qualitativo:
   - t-shirt beige still life;
   - borsa nera;
   - sneaker;
   - dettaglio di tessuto;
   - abito su manichino.

   Per ogni scena registra latenza, dati estratti e tipologia di scatto.
2. **Per la produzione con immagini riservate**: usare la variante a pagamento con `AI_REQUIRE_ZDR=true` e `AI_RESPONSE_FORMAT=json_schema`, dopo un `npm run ai:check`. Va impostato un limite di credito su OpenRouter. Questa scelta va approvata, perché comporta una spesa.
3. Da valutare: chiave propria del provider (BYOK) per limiti dedicati. Le policy sui dati vanno verificate separatamente.
