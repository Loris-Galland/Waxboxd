import { Track } from './track.model';

/** What somebody said about a track. `value` is 0 when they only commented. */
export interface Review {
  value: number;
  comments: string[];
}

export interface Member {
  id: string;
  name: string;
  hasAvatar: boolean;
  mine: boolean;
}

export interface Profile {
  id: string;
  name: string;
  bio: string;
  createdAt: string;
  mine: boolean;
  hasAvatar?: boolean;
  visibility?: 'public' | 'friends';
  /** Friends-only profile seen by somebody else: only the name and the picture are given. */
  restricted?: boolean;
  stats: { tracks: number; ratings: number; comments: number; friends: number };
  /** The records pinned by the user, 4 at most, with this user's rating and comments. */
  top: (Track & { review?: Review })[];
  favorites: Track[];
  /** Public tracks posted by this user. */
  tracks: Track[];
  /** Latest ratings and comments, like a listening diary. */
  recent: { track: Track; date: string; review: Review }[];
}
