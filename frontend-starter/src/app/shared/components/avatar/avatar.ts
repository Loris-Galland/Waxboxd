import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { ProfileService } from '../../services/profile.service';

/** Round profile picture, or the initial of the name. */
@Component({
  selector: 'app-avatar',
  template: `
    @if (url(); as src) {
      <img [src]="src" [alt]="'Photo de ' + name()" />
    } @else {
      <span aria-hidden="true">{{ name().charAt(0).toUpperCase() }}</span>
    }
  `,
  styles: `
    :host { display: grid; place-items: center; flex: none; width: 8rem; height: 8rem; overflow: hidden; color: var(--ink); background: var(--gold); border-radius: 50%; }
    img { width: 100%; height: 100%; object-fit: cover; }
    span { font-family: var(--font-title); font-size: 3.6rem; }
  `,
})
export class AvatarComponent {
  readonly userId = input.required<string>();
  readonly name = input.required<string>();
  readonly hasAvatar = input(false);
  /** Changed by the parent after an upload, to download the new picture. */
  readonly version = input(0);

  private readonly service = inject(ProfileService);
  protected readonly url = signal('');
  private request?: Subscription;

  constructor() {
    effect(() => {
      const id = this.userId();
      const has = this.hasAvatar();
      this.version();
      untracked(() => this.load(id, has));
    });
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  private load(id: string, has: boolean): void {
    this.clear();
    if (!has) return;
    this.request = this.service.avatar(id).subscribe({
      next: (blob) => this.url.set(URL.createObjectURL(blob)),
      error: (error) => console.error('[Avatar] Photo indisponible', id, error),
    });
  }

  private clear(): void {
    this.request?.unsubscribe();
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.url.set('');
  }
}
