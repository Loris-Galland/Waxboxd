import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { Member, Profile } from '../models/profile.model';
import { User } from '../models/user.model';
import { AuthService } from './auth.service';

/** Profiles, favourites and the four records pinned on a profile. */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** Ids of my favourite tracks, shared by every heart button. */
  readonly favorites = signal<ReadonlySet<string>>(new Set());
  private loadedFor: string | null = null;

  /** Loaded once per session (again after another account logs in). */
  loadFavorites(): void {
    const token = this.auth.token();
    if (!token || this.loadedFor === token) return;
    this.loadedFor = token;
    this.favorites.set(new Set());
    this.http.get<string[]>('/api/favorites').subscribe({
      next: (ids) => this.favorites.set(new Set(ids)),
      error: (error) => {
        console.error('[Profile] Favoris indisponibles', error);
        this.loadedFor = null;
      },
    });
  }

  setFavorite(id: string, favorite: boolean) {
    const url = `/api/tracks/${id}/favorite`;
    const request = favorite ? this.http.put<void>(url, {}) : this.http.delete<void>(url);
    return request.pipe(
      tap(() => {
        const next = new Set(this.favorites());
        if (favorite) next.add(id);
        else next.delete(id);
        this.favorites.set(next);
      }),
    );
  }

  members(q: string, page: number, limit: number) {
    return this.http.get<{ items: Member[]; total: number; page: number; pages: number }>('/api/users', {
      params: { q, page, limit },
    });
  }

  /** `me` is my own profile. */
  get(id: string) {
    return this.http.get<Profile>(`/api/users/${id}/profile`);
  }

  save(name: string, bio: string, profileVisibility: 'public' | 'friends') {
    return this.http
      .put<User>('/api/users/me', { name, bio, profileVisibility })
      .pipe(tap((user) => this.auth.currentUser.set(user)));
  }

  /** Protected by the JWT, so fetched as a Blob like the covers. */
  avatar(userId: string) {
    return this.http.get(`/api/users/${userId}/avatar`, { responseType: 'blob' });
  }

  uploadAvatar(file: File) {
    const body = new FormData();
    body.append('avatar', file);
    return this.http
      .put<User>('/api/users/me/avatar', body)
      .pipe(tap((user) => this.auth.currentUser.set(user)));
  }

  setTop(trackIds: string[]) {
    return this.http.put<{ top: string[] }>('/api/users/me/top', { trackIds });
  }
}
