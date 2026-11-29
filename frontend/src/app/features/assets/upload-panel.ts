import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { Icon } from '../../shared/icon';
import { filesFromDrop } from './import-files';
import { UploadItem, UploadService } from './upload.service';
@Component({
  selector: 'app-upload-panel',
  standalone: true,
  imports: [DatePipe, RouterLink, Icon],
  templateUrl: './upload-panel.html',
  styleUrl: './upload-panel.scss',
})
export class UploadPanel {
  readonly queue = inject(UploadService);
  private destroy = inject(DestroyRef);
  private auth = inject(AuthService);
  private files = viewChild.required<ElementRef<HTMLInputElement>>('files');
  choose() {
    this.files().nativeElement.click();
  }
  readonly validUpload = (item: { state: string }) => item.state !== 'error';
  overallProgress() {
    const items = this.queue.items().filter(this.validUpload);
    if (items.some((i) => i.state === 'uploading' && i.progress === null)) return null;
    const bytes = items.reduce((sum, i) => sum + i.file.size, 0);
    if (!bytes) return 0;
    return Math.round(
      items.reduce(
        (sum, i) =>
          sum + i.file.size * (['done', 'processing'].includes(i.state) ? 100 : (i.progress ?? 0)),
        0,
      ) / bytes,
    );
  }
  readonly reading = signal(false);
  readonly readCount = signal(0);
  readonly importMessage = signal('');
  readonly problemsOnly = signal(false);
  errorCount() {
    return this.queue.items().filter((item) => item.state === 'error').length;
  }
  problematic(item: UploadItem) {
    return (
      item.state === 'error' ||
      !!(item.assetId && this.queue.analysis.tasks()[item.assetId]?.phase === 'error')
    );
  }
  problemCount() {
    return this.queue.items().filter((item) => this.problematic(item)).length;
  }
  visibleItems() {
    return this.problemsOnly()
      ? this.queue.items().filter((item) => this.problematic(item))
      : this.queue.items();
  }
  batchTitle() {
    const pending = this.queue.items().some((item) => !['done', 'error'].includes(item.state));
    return pending
      ? 'Caricamento in corso.'
      : this.errorCount()
        ? 'Lotto concluso con file rifiutati.'
        : 'Caricamento concluso.';
  }
  fileProgress(item: UploadItem) {
    return item.state === 'done' || item.state === 'processing'
      ? 100
      : item.state === 'queued' || item.state === 'paused'
        ? 0
        : item.state === 'error'
          ? (item.progress ?? 0)
          : item.progress;
  }
  progressLabel(item: UploadItem) {
    return item.state === 'done'
      ? 'Upload completato'
      : item.state === 'error'
        ? 'File rifiutato'
        : item.state === 'processing'
          ? 'Trasferito · elaborazione server'
          : item.state === 'queued' || item.state === 'paused'
            ? 'In attesa'
            : item.progress === null
              ? 'Trasferimento…'
              : item.progress + '%';
  }
  readonly minimized = signal(false);
  readonly dragging = signal(false);
  readonly labels = {
    queued: 'In coda',
    paused: 'In attesa di ripresa automatica',
    uploading: 'Trasferimento',
    processing: 'Elaborazione server',
    done: 'Caricata',
    error: 'Non caricata',
  };
  maxMb() {
    return (this.queue.maxBytes / 1048576).toLocaleString('it-IT');
  }
  select(event: Event) {
    const input = event.target as HTMLInputElement;
    this.queue.add(Array.from(input.files ?? []));
    input.value = '';
  }
  leave(event: DragEvent) {
    if (
      !(event.relatedTarget instanceof Node) ||
      !(event.currentTarget as HTMLElement).contains(event.relatedTarget)
    )
      this.dragging.set(false);
  }
  async drop(event: DragEvent) {
    event.preventDefault();
    this.dragging.set(false);
    if (!event.dataTransfer) return;
    const userId = this.auth.user()?.id;
    this.reading.set(true);
    this.readCount.set(0);
    this.importMessage.set('');
    try {
      const result = await filesFromDrop(event.dataTransfer, (count) => this.readCount.set(count));
      if (this.destroy.destroyed || this.auth.user()?.id !== userId) return;
      this.queue.add(result.files, result.paths);
      this.importMessage.set(
        result.errors.join(' ') ||
          (!result.files.length ? 'La cartella è vuota o non contiene file leggibili.' : ''),
      );
    } catch {
      this.importMessage.set(
        'Impossibile leggere questa cartella. Prova il pulsante Scegli cartella.',
      );
    } finally {
      this.reading.set(false);
    }
  }
  summary() {
    const items = this.queue.items();
    return `${items.filter((i) => i.state === 'done').length} caricate, ${items.filter((i) => i.state === 'error').length} non caricate, ${items.filter((i) => !['done', 'error'].includes(i.state)).length} in corso.`;
  }
}
