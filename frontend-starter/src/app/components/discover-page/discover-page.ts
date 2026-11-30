import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { debounceTime, distinctUntilChanged, map, Subscription } from 'rxjs';
import { Track } from '../../shared/models/track.model';
import { DiscoverQuery, SocialService } from '../../shared/services/social.service';
import { PlayerService } from '../../shared/services/player.service';
import { SleeveComponent } from '../../shared/components/sleeve/sleeve';
import { StarsComponent } from '../../shared/components/stars/stars';
import { CoverPlayComponent } from '../../shared/components/cover-play/cover-play';
import { HeartComponent } from '../../shared/components/heart/heart';

/** Home page: public tracks, or the ones friends share with me, to listen and rate. */
@Component({
  imports: [ReactiveFormsModule, RouterLink, MatPaginatorModule, SleeveComponent, StarsComponent, HeartComponent, CoverPlayComponent],
  templateUrl: './discover-page.html',
  styleUrl: './discover-page.css',
})
export class DiscoverPageComponent {
  private readonly social = inject(SocialService);
  protected readonly player = inject(PlayerService);

  readonly tracks = signal<Track[]>([]);
  readonly scope = signal<DiscoverQuery['scope']>('public');
  readonly sort = signal<DiscoverQuery['sort']>('recent');
  readonly page = signal(1);
  readonly limit = signal(12);
  readonly total = signal(0);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly search = new FormControl('', { nonNullable: true });
  private query = '';
  private listRequest?: Subscription;

  constructor() {
    this.load();
    this.search.valueChanges
      .pipe(map((v) => v.trim()), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((query) => {
        this.query = query;
        this.restart();
      });
    inject(DestroyRef).onDestroy(() => this.listRequest?.unsubscribe());
  }

  showScope(scope: DiscoverQuery['scope']): void {
    this.scope.set(scope);
    this.restart();
  }

  showSort(sort: DiscoverQuery['sort']): void {
    this.sort.set(sort);
    this.restart();
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.limit.set(event.pageSize);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    // Cancels the previous request so an old answer can never overwrite a newer one.
    this.listRequest?.unsubscribe();
    this.listRequest = this.social
      .discover({ scope: this.scope(), sort: this.sort(), q: this.query, page: this.page(), limit: this.limit() })
      .subscribe({
        next: (response) => {
          this.tracks.set(response.items);
          this.total.set(response.total);
          this.loading.set(false);
        },
        error: (error: { error?: { message?: string } }) => {
          console.error('[DiscoverPage] Chargement impossible', error);
          this.tracks.set([]);
          this.error.set(error.error?.message ?? 'Impossible de charger les musiques');
          this.loading.set(false);
        },
      });
  }

  private restart(): void {
    this.page.set(1);
    this.load();
  }
}
