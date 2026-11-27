import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { UploadService } from './upload.service';
@Component({
  selector: 'app-upload-panel',
  standalone: true,
  imports: [DatePipe],
  template: ` <section
      class="upload-area"
      [class.dragging]="dragging()"
      (dragover)="$event.preventDefault(); dragging.set(true)"
      (dragleave)="dragging.set(false)"
      (drop)="drop($event)"
    >
      <div>
        <h2>Nuove fotografie</h2>
        <p>Trascina qui i file JPEG o PNG. Ogni foto viene caricata separatamente.</p>
      </div>
      <label class="button" for="files">Seleziona fotografie</label
      ><input
        class="sr-only"
        id="files"
        type="file"
        accept="image/jpeg,image/png"
        multiple
        (change)="select($event)"
      />
    </section>
    @if (queue.items().length) {
      <section class="queue" aria-label="Coda di caricamento">
        <header>
          <h2>
            Caricamenti <span>{{ queue.items().length }}</span>
          </h2>
          <button (click)="queue.dismiss()">Chiudi esiti conclusi</button>
        </header>
        @if (queue.pausedUntil(); as until) {
          <p role="status">
            Limite temporaneo di caricamento raggiunto. Coda in pausa: i file in attesa ripartiranno
            automaticamente alle {{ until | date: 'HH:mm:ss' }}. Le richieste già in corso possono
            terminare.
          </p>
        }
        @for (item of queue.items(); track item.id) {
          <div class="queue-row">
            <strong>{{ item.file.name }}</strong><span>{{ labels[item.state] }}</span>
            @if (item.state === 'uploading') {
              <progress
                [value]="item.progress"
                max="100"
                [attr.aria-label]="'Caricamento ' + item.file.name"
              ></progress
              ><span>{{ item.progress === null ? 'Trasferimento…' : item.progress + '%' }}</span>
            }
            @if (item.message) {
              <p role="alert">{{ item.message }}</p>
            }
          </div>
        }
        <p role="status">{{ summary() }}</p>
      </section>
    }`,
  styles: `
    .upload-area {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      padding: 28px;
      border: 1px dashed var(--line);
      border-radius: var(--radius);
      background: var(--paper);
    }
    .dragging {
      outline: 3px solid var(--ink);
    }
    h2 {
      font-size: 16px;
      margin: 0 0 8px;
    }
    p {
      margin: 0;
      color: var(--muted);
    }
    .queue {
      margin-top: 20px;
      padding: 24px;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: var(--radius);
    }
    header {
      display: flex;
      justify-content: space-between;
      gap: 16px;
    }
    .queue-row {
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
      padding: 16px 0;
      border-top: 1px solid var(--line);
    }
    strong {
      overflow-wrap: anywhere;
      flex: 1;
      min-width: 150px;
    }
    progress {
      width: 120px;
      accent-color: var(--ink);
    }
    @media (max-width: 700px) {
      .upload-area {
        align-items: stretch;
        flex-direction: column;
      }
      header {
        flex-direction: column;
      }
    }
  `,
})
export class UploadPanel {
  readonly queue = inject(UploadService);
  readonly dragging = signal(false);
  readonly labels = {
    queued: 'In coda',
    paused: 'In attesa di ripresa automatica',
    uploading: 'Trasferimento',
    processing: 'Elaborazione server',
    done: 'Caricata',
    error: 'Non caricata',
  };
  select(event: Event) {
    const input = event.target as HTMLInputElement;
    this.queue.add(Array.from(input.files ?? []));
    input.value = '';
  }
  drop(event: DragEvent) {
    event.preventDefault();
    this.dragging.set(false);
    this.queue.add(Array.from(event.dataTransfer?.files ?? []));
  }
  summary() {
    const items = this.queue.items();
    return `${items.filter((i) => i.state === 'done').length} caricate, ${items.filter((i) => i.state === 'error').length} non caricate, ${items.filter((i) => !['done', 'error'].includes(i.state)).length} in corso.`;
  }
}
