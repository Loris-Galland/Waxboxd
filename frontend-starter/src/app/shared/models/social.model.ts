export interface RatingSummary {
  ratingAvg: number;
  ratingCount: number;
  myRating: number | null;
}

export interface TrackComment {
  id: string;
  text: string;
  authorName: string;
  createdAt: string;
  canDelete: boolean;
}

/** `id` is the friendship (used to accept or remove), `userId` the other person. */
export interface FriendLink {
  id: string;
  userId: string;
  name: string;
}

export interface FriendLists {
  friends: FriendLink[];
  incoming: FriendLink[];
  outgoing: FriendLink[];
}

export interface Activity {
  id: string;
  type: 'publish' | 'rate' | 'comment';
  value?: number;
  actorName: string;
  trackId: string;
  trackTitle: string;
  date: string;
}
