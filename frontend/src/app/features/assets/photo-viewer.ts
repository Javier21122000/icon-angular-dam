import { Subscription } from 'rxjs';
import { AssetService } from './asset.service';
import { apiErrorMessage } from '../../core/api/api-error';
import { originalFilename } from './original-file';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  afterEveryRender,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from '../../shared/icon';
@Component({
  selector: 'app-photo-viewer',
  standalone: true,
  imports: [Icon],
  templateUrl: './photo-viewer.html',
  styleUrl: './photo-viewer.scss',
})
export class PhotoViewer {
  readonly url = input('');
  readonly photoId = input('');
  readonly name = input('');
  readonly previous = input(false);
  readonly next = input(false);
  readonly navigate = output<number>();
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private api = inject(AssetService);
  private destroy = inject(DestroyRef);
  private request?: Subscription;
  private originalObjectUrl = '';
  private originalBlob?: Blob;
  private filename = '';
  private downloads = new Map<string, ReturnType<typeof setTimeout>>();
  readonly mode = signal<'preview' | 'original'>('preview');
  readonly originalUrl = signal('');
  readonly loading = signal(false);
  readonly error = signal('');
  readonly fit = signal(0);
  readonly source = computed(() => (this.mode() === 'original' ? this.originalUrl() : this.url()));
  readonly percent = computed(() => Math.round(this.fit() * this.zoom() * 100));
  readonly maxZoom = computed(() => Math.max(4, this.fit() ? 1 / this.fit() : 4));
  readonly minZoom = computed(() => Math.min(1, this.fit() ? 1 / this.fit() : 1));
  readonly zoom = signal(1);
  readonly zoomMode = signal<'fit' | 'native' | 'custom'>('fit');
  readonly x = signal(0);
  readonly y = signal(0);
  readonly failed = signal(false);
  private pointer?: { id: number; x: number; y: number };
  private opener?: HTMLElement;
  // Last control focused inside the viewer, and whether focus is temporarily parked on the dialog
  // because that control became disabled (e.g. while the next photo or the original is loading).
  private focusTarget?: HTMLElement;
  private focusParked = false;
  constructor() {
    afterEveryRender(() => this.keepFocus());
    effect(() => {
      this.photoId();
      this.url();
      this.releaseOriginal();
      this.mode.set('preview');
      this.fit.set(0);
      this.error.set('');
      this.reset();
      this.failed.set(false);
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        this.measure();
        this.reset();
      });
      observer.observe(this.stage().nativeElement);
      this.destroy.onDestroy(() => observer.disconnect());
    });
    this.destroy.onDestroy(() => {
      this.releaseOriginal();
      for (const [url, timer] of this.downloads) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      this.downloads.clear();
    });
  }
  choose(mode: 'preview' | 'original') {
    if (mode === this.mode() && this.loading()) return;
    if (mode === this.mode() && !this.failed() && (mode === 'preview' || this.originalObjectUrl)) {
      this.reset();
      this.measure();
      return;
    }
    this.releaseOriginal();
    this.mode.set(mode);
    this.error.set('');
    this.failed.set(false);
    this.fit.set(0);
    this.reset();
    if (mode === 'original') this.loadOriginal();
  }
  private releaseOriginal() {
    this.request?.unsubscribe();
    this.request = undefined;
    this.loading.set(false);
    if (this.originalObjectUrl) URL.revokeObjectURL(this.originalObjectUrl);
    this.originalObjectUrl = '';
    this.originalUrl.set('');
    this.originalBlob = undefined;
    this.filename = '';
  }
  loadOriginal(download = false) {
    if (!this.photoId() || this.loading()) return;
    if (download && this.originalBlob) {
      this.save(this.originalBlob, this.filename);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    const id = this.photoId();
    this.request = this.api.original(id).subscribe({
      next: (response) => {
        this.loading.set(false);
        if (id !== this.photoId()) return;
        const blob = response.body;
        if (!blob?.size || !['image/jpeg', 'image/png'].includes(blob.type.split(';')[0]!)) {
          this.error.set('Il servizio non ha restituito un originale JPEG o PNG valido.');
          return;
        }
        const filename = originalFilename(response.headers.get('Content-Disposition'), blob.type);
        if (download) this.save(blob, filename);
        else {
          this.originalBlob = blob;
          this.filename = filename;
          this.originalObjectUrl = URL.createObjectURL(blob);
          this.originalUrl.set(this.originalObjectUrl);
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(
          error.status === 404
            ? 'Originale non disponibile o non accessibile.'
            : apiErrorMessage(error),
        );
      },
    });
  }
  private save(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    this.downloads.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url);
        this.downloads.delete(url);
      }, 1000),
    );
  }
  measure() {
    const stage = this.stage().nativeElement,
      image = stage.querySelector('img');
    if (image?.naturalWidth && image.naturalHeight && stage.clientWidth && stage.clientHeight)
      this.fit.set(
        Math.min(stage.clientWidth / image.naturalWidth, stage.clientHeight / image.naturalHeight),
      );
  }
  native() {
    if (this.fit()) {
      this.zoom.set(1 / this.fit());
      this.zoomMode.set('native');
      this.x.set(0);
      this.y.set(0);
    }
  }
  @HostListener('window:resize') resized() {
    this.measure();
    this.reset();
  }
  open() {
    this.opener = document.activeElement as HTMLElement;
    this.reset();
    this.dialog().nativeElement.showModal();
    this.measure();
  }
  close() {
    this.focusTarget = undefined;
    this.focusParked = false;
    this.dialog().nativeElement.close();
    this.releaseOriginal();
    this.mode.set('preview');
    this.error.set('');
    this.fit.set(0);
    this.reset();
    this.opener?.focus({ preventScroll: true });
  }
  reset() {
    this.zoom.set(1);
    this.zoomMode.set('fit');
    this.x.set(0);
    this.y.set(0);
    this.pointer = undefined;
  }
  scale(delta: number) {
    const previous = this.zoom();
    const next = Math.max(this.minZoom(), Math.min(this.maxZoom(), previous + delta));
    // Keep the same image point under the centre of the viewport, then constrain edges.
    this.zoom.set(next);
    this.x.set((this.x() * next) / previous);
    this.y.set((this.y() * next) / previous);
    this.clampPan();
    this.pointer = undefined;
    this.zoomMode.set(
      Math.abs(next - 1) < 1e-6
        ? 'fit'
        : Math.abs(next * this.fit() - 1) < 1e-6
          ? 'native'
          : 'custom',
    );
  }
  private clampPan() {
    const stage = this.stage().nativeElement,
      img = stage.querySelector('img');
    if (!img?.naturalWidth || !img.naturalHeight) return;
    const fit = Math.min(
      stage.clientWidth / img.naturalWidth,
      stage.clientHeight / img.naturalHeight,
    );
    const maxX = Math.max(0, (img.naturalWidth * fit * this.zoom() - stage.clientWidth) / 2);
    const maxY = Math.max(0, (img.naturalHeight * fit * this.zoom() - stage.clientHeight) / 2);
    this.x.set(Math.max(-maxX, Math.min(maxX, this.x())));
    this.y.set(Math.max(-maxY, Math.min(maxY, this.y())));
  }
  start(event: PointerEvent) {
    if (this.zoom() <= 1 || event.button !== 0) return;
    event.preventDefault();
    this.stage().nativeElement.setPointerCapture(event.pointerId);
    this.pointer = {
      id: event.pointerId,
      x: event.clientX - this.x(),
      y: event.clientY - this.y(),
    };
  }
  pan(event: PointerEvent) {
    if (this.pointer?.id !== event.pointerId) return;
    this.x.set(event.clientX - this.pointer.x);
    this.y.set(event.clientY - this.pointer.y);
    this.clampPan();
  }

  stop() {
    this.pointer = undefined;
  }
  /**
   * Arrow keys reach the viewer even when focus fell back to <body> (a focused control was
   * disabled, or a click landed on a non-focusable area). Runs only while the dialog is open;
   * keys() stops propagation, so AssetDetail's window listener never handles the same event.
   */
  @HostListener('document:keydown', ['$event']) documentKeys(event: KeyboardEvent) {
    if (this.dialog().nativeElement.open) this.keys(event);
  }
  remember(event: FocusEvent) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target === this.dialog().nativeElement) return;
    this.focusTarget = target;
    this.focusParked = false;
  }
  private keepFocus() {
    const dialog = this.dialog().nativeElement,
      target = this.focusTarget,
      active = document.activeElement;
    if (!dialog.open || !target) return;
    if (this.focusParked) {
      if (active !== dialog) this.focusParked = false;
      else if (target.isConnected && !target.matches(':disabled'))
        target.focus({ preventScroll: true });
      return;
    }
    if (target.matches(':disabled') && (active === target || !dialog.contains(active))) {
      dialog.focus({ preventScroll: true });
      this.focusParked = true;
    }
  }
  keys(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      !['ArrowLeft', 'ArrowRight'].includes(event.key)
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"]',
      )
    )
      return;
    if (target?.closest('dialog') && target.closest('dialog') !== this.dialog().nativeElement)
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft' && this.previous()) this.navigate.emit(-1);
    if (event.key === 'ArrowRight' && this.next()) this.navigate.emit(1);
  }
}
