import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { debounceTime, distinctUntilChanged, map, Subscription } from 'rxjs';
import { Member } from '../../shared/models/profile.model';
import { ProfileService } from '../../shared/services/profile.service';
import { AvatarComponent } from '../../shared/components/avatar/avatar';

export const MEMBERS_PER_PAGE = 24;

/** Everyone registered, with a search by name. Each card opens the profile. */
@Component({
  imports: [ReactiveFormsModule, RouterLink, MatPaginatorModule, AvatarComponent],
  templateUrl: './members-page.html',
  styleUrl: './members-page.css',
})
export class MembersPageComponent {
  private readonly service = inject(ProfileService);

  readonly members = signal<Member[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly search = new FormControl('', { nonNullable: true });
  protected readonly perPage = MEMBERS_PER_PAGE;
  private query = '';
  private request?: Subscription;

  constructor() {
    this.load();
    this.search.valueChanges
      .pipe(map((v) => v.trim()), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((query) => {
        this.query = query;
        this.page.set(1);
        this.load();
      });
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    // Cancels the previous request so an old answer can never overwrite a newer one.
    this.request?.unsubscribe();
    this.request = this.service.members(this.query, this.page(), MEMBERS_PER_PAGE).subscribe({
      next: (response) => {
        this.members.set(response.items);
        this.total.set(response.total);
        this.loading.set(false);
      },
      error: (error: { error?: { message?: string } }) => {
        console.error('[MembersPage] Chargement impossible', error);
        this.members.set([]);
        this.error.set(error.error?.message ?? 'Impossible de charger les membres');
        this.loading.set(false);
      },
    });
  }
}
