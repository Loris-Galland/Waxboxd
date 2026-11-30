import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import { Track } from '../models/track.model';
import { Activity, FriendLists, RatingSummary, TrackComment } from '../models/social.model';

export interface DiscoverQuery {
  scope: 'public' | 'shared';
  sort: 'recent' | 'top';
  q: string;
  page: number;
  limit: number;
}

/** HTTP calls for sharing, ratings, comments, friends and the activity feed. */
@Injectable({ providedIn: 'root' })
export class SocialService {
  private readonly http = inject(HttpClient);

  discover({ q, ...query }: DiscoverQuery) {
    return this.http.get<Page<Track>>('/api/discover', { params: q ? { ...query, q } : { ...query } });
  }

  setVisibility(id: string, visibility: 'public' | 'private') {
    return this.http.put<Track>(`/api/tracks/${id}/visibility`, { visibility });
  }

  /** Replaces the whole list: an empty array stops every share. */
  setShares(id: string, userIds: string[]) {
    return this.http.put<{ sharedWith: string[] }>(`/api/tracks/${id}/shares`, { userIds });
  }

  rate(id: string, value: number) {
    return this.http.put<RatingSummary>(`/api/tracks/${id}/rating`, { value });
  }

  unrate(id: string) {
    return this.http.delete<RatingSummary>(`/api/tracks/${id}/rating`);
  }

  comments(id: string) {
    return this.http.get<TrackComment[]>(`/api/tracks/${id}/comments`);
  }

  addComment(id: string, text: string) {
    return this.http.post<TrackComment>(`/api/tracks/${id}/comments`, { text });
  }

  deleteComment(id: string, commentId: string) {
    return this.http.delete<void>(`/api/tracks/${id}/comments/${commentId}`);
  }

  friends() {
    return this.http.get<FriendLists>('/api/friends');
  }

  invite(email: string) {
    return this.http.post<{ status: 'pending' | 'accepted'; name: string }>('/api/friends', { email });
  }

  accept(friendshipId: string) {
    return this.http.put<{ status: string }>(`/api/friends/${friendshipId}/accept`, {});
  }

  /** Refuses, cancels or removes. */
  removeFriend(friendshipId: string) {
    return this.http.delete<void>(`/api/friends/${friendshipId}`);
  }

  activity() {
    return this.http.get<Activity[]>('/api/activity');
  }
}
