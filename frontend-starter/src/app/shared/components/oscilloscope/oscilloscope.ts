import { afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { AudioEngineService } from '../../services/audio-engine.service';

/** Number of samples drawn: 1024 at 44.1 kHz ≈ 23 ms, two or three periods of a low note. */
export const SCOPE_WINDOW = 1024;
const MAX_PIXEL_RATIO = 1.5;

/**
 * Trigger of the oscilloscope: the first place where the signal crosses zero going up.
 * Starting every frame there keeps a steady note still on screen instead of sliding.
 * Returns 0 when there is no crossing (silence, or a window too short).
 */
export function triggerIndex(samples: ArrayLike<number>, window = SCOPE_WINDOW): number {
  const last = samples.length - window;
  for (let i = 1; i <= last; i++) {
    if (samples[i - 1] < 0 && samples[i] >= 0) return i;
  }
  return 0;
}

/** Real-time oscilloscope: the shape of the sound wave, like on a lab screen. */
@Component({
  selector: 'app-oscilloscope',
  template: `<canvas #canvas role="img" aria-label="Oscilloscope, forme du signal en temps réel"></canvas>`,
  styles: `
    /* Écran vert de labo, quadrillé, dans un boîtier noir. */
    :host {
      display: block;
      height: 150px;
      padding: 6px;
      background:
        linear-gradient(#ffffff10 1px, transparent 1px) 0 0 / 100% 25%,
        linear-gradient(90deg, #ffffff10 1px, transparent 1px) 0 0 / 12.5% 100%,
        #0d1830;
      border-radius: 4px;
    }
    canvas { display: block; width: 100%; height: 100%; }
  `,
})
export class OscilloscopeComponent {
  private readonly engine = inject(AudioEngineService);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private frame = 0;
  private color = '#96bda3';

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.color = getComputedStyle(this.canvas().nativeElement).getPropertyValue('--teal').trim() || this.color;
      const loop = () => {
        this.draw();
        this.frame = requestAnimationFrame(loop);
      };
      this.frame = requestAnimationFrame(loop);
    });
    destroyRef.onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private draw(): void {
    const canvas = this.canvas().nativeElement;
    const context = canvas.getContext('2d');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!context || !width || !height) return;

    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const samples = this.engine.timeDomain();
    const middle = height / 2;
    context.lineWidth = 2.5;
    context.strokeStyle = this.color;
    // Soft glow of a phosphor screen.
    context.shadowColor = this.color;
    context.shadowBlur = 6;
    context.beginPath();

    if (!samples) {
      // Before the first play: the flat line of an oscilloscope waiting for a signal.
      context.moveTo(0, middle);
      context.lineTo(width, middle);
    } else {
      const start = triggerIndex(samples);
      const count = Math.min(SCOPE_WINDOW, samples.length - start);
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1)) * width;
        const y = middle - samples[start + i] * (middle - 4);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
    }
    context.stroke();
  }
}
