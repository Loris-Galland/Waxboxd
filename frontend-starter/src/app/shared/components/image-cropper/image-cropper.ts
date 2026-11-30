import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { cropRect } from './crop';

const PREVIEW = 260;
const RESULT = 512;

/** Lets the user choose the part of a picture to keep, and gives it back as a square JPEG. */
@Component({
  selector: 'app-image-cropper',
  template: `
    <p class="help">Fais glisser l'image, ou utilise les curseurs.</p>
    <canvas
      #canvas
      [width]="preview"
      [height]="preview"
      role="img"
      aria-label="Aperçu du recadrage"
      (pointerdown)="startDrag($event)"
      (pointermove)="drag($event)"
      (pointerup)="last = null"
      (pointercancel)="last = null"
    ></canvas>
    <label>Zoom<input type="range" min="1" max="4" step="0.05" [value]="zoom()" (input)="zoom.set(value($event))" /></label>
    <label>Gauche / droite<input type="range" min="0" max="1" step="0.01" [value]="x()" (input)="x.set(value($event))" /></label>
    <label>Haut / bas<input type="range" min="0" max="1" step="0.01" [value]="y()" (input)="y.set(value($event))" /></label>
    <div class="buttons">
      <button type="button" [disabled]="!ready()" (click)="confirm()">Utiliser ce cadrage</button>
      <button type="button" class="ghost" (click)="cancelled.emit()">Annuler</button>
    </div>
  `,
  styles: `
    :host { display: block; margin: 0.8rem 0; padding: 1rem; background: var(--surface-2); border-radius: 10px; }
    .help { margin: 0 0 0.6rem; color: var(--muted); font-size: 0.85rem; }
    canvas { display: block; max-width: 100%; border-radius: 50%; background: var(--surface); cursor: grab; touch-action: none; }
    input[type='range'] { padding: 0; background: none; border: 0; accent-color: var(--gold); }
    label { max-width: 260px; margin: 0.5rem 0; }
    .buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  `,
})
export class ImageCropperComponent {
  readonly file = input.required<File>();
  readonly cropped = output<File>();
  readonly cancelled = output<void>();

  protected readonly preview = PREVIEW;
  readonly zoom = signal(1);
  readonly x = signal(0.5);
  readonly y = signal(0.5);
  readonly ready = signal(false);
  protected last: { x: number; y: number } | null = null;

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private image = new Image();
  private url = '';

  constructor() {
    effect(() => this.load(this.file()));
    effect(() => {
      if (this.ready()) this.draw(this.canvas().nativeElement, PREVIEW, this.zoom(), this.x(), this.y());
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  protected value(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  protected startDrag(event: PointerEvent): void {
    this.last = { x: event.clientX, y: event.clientY };
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    if (!this.last || !this.ready()) return;
    const { naturalWidth: w, naturalHeight: h } = this.image;
    const { size } = cropRect(w, h, this.zoom(), this.x(), this.y());
    const scale = size / (event.target as HTMLElement).clientWidth;
    const move = (position: number, pixels: number, free: number) =>
      free > 0 ? Math.min(1, Math.max(0, position - (pixels * scale) / free)) : position;
    this.x.set(move(this.x(), event.clientX - this.last.x, w - size));
    this.y.set(move(this.y(), event.clientY - this.last.y, h - size));
    this.last = { x: event.clientX, y: event.clientY };
  }

  protected confirm(): void {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = RESULT;
    this.draw(canvas, RESULT, this.zoom(), this.x(), this.y());
    canvas.toBlob(
      (blob) => {
        if (blob) this.cropped.emit(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9,
    );
  }

  private load(file: File): void {
    this.release();
    this.ready.set(false);
    this.url = URL.createObjectURL(file);
    this.image = new Image();
    this.image.onload = () => this.ready.set(true);
    this.image.onerror = () => console.error('[ImageCropper] Image illisible', file.name);
    this.image.src = this.url;
  }

  private draw(canvas: HTMLCanvasElement, side: number, zoom: number, x: number, y: number): void {
    const context = canvas.getContext('2d');
    if (!context) return;
    const { sx, sy, size } = cropRect(this.image.naturalWidth, this.image.naturalHeight, zoom, x, y);
    // JPEG has no transparency: transparent pixels get a light background instead of black.
    context.fillStyle = '#f1ece1';
    context.fillRect(0, 0, side, side);
    context.drawImage(this.image, sx, sy, size, size, 0, 0, side, side);
  }

  private release(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = '';
  }
}
