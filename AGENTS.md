# AGENTS.md — ICON

Regole di collaborazione per tutti gli agenti AI (Claude Code, Codex, GitHub Copilot, ChatGPT) che lavorano su questo repository. Il progetto è descritto in [docs/PROGETTAZIONE.md](docs/PROGETTAZIONE.md); il codice e [docs/API.md](docs/API.md) sono la fonte di verità per ciò che è implementato.

## Ruoli

- **Claude Code**: setup NestJS, PostgreSQL, entità, migrazioni, autenticazione, servizi, upload, AI e test backend.
- **Codex**: Angular, componenti UI, responsive, integrazione del contratto REST, upload queue, stati, feedback ed E2E.
- **GitHub Copilot**: revisione indipendente dei diff, qualità, regressioni, analisi dei test, suggerimenti di correzione.
- **ChatGPT**: coordinamento, progettazione, priorità e preparazione della spiegazione tecnica.
- **Javier**: proprietario delle decisioni, verifica dei risultati, comprensione del codice e unico responsabile di commit e push.

## Regole

1. Nessun commit, push, merge o modifica della storia Git automatica. Presentare diff e risultati dei test e attendere l'approvazione umana.
2. Nessun dato riservato, segreto, credenziale o asset senza diritti di pubblicazione in Git, nella documentazione pubblica o in strumenti di terzi non autorizzati.
3. Ogni agente lavora nell'area assegnata. Non cambiare il contratto delle API senza coordinare frontend e backend.
4. Implementare una fase alla volta, con modifiche ridotte, verificabili e con test pertinenti. Nessuna feature fuori perimetro senza approvazione.
5. Non dichiarare test eseguiti se non sono stati realmente eseguiti e non nascondere errori con mock non dichiarati.
6. Documentare il comportamento del codice e le decisioni tecniche in modo che il progetto rimanga comprensibile e manutenibile.

## Convenzioni tecniche

- `backend/` e `frontend/` hanno script e dipendenze indipendenti.
- Backend: NestJS in ESM (import relativi con estensione `.js`), test con Vitest (`npm test`, `npm run test:e2e`), lint con oxlint, `npm run typecheck`.
- Database: `synchronize` sempre disattivato; lo schema cambia solo con migrazioni TypeORM. In produzione TLS con verifica del certificato.
- Configurazione solo tramite variabili d'ambiente; `.env` mai in Git, `.env.example` solo con placeholder.
- Nessun servizio di telemetria o di terzi senza approvazione.
