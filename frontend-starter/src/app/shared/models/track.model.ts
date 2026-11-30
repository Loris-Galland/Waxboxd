/** Audio track metadata returned by the API. */
export interface Track {
  id: string;
  title: string;
  originalName: string;
  mimeType: string;
  size: number;
  hasCover: boolean;
  /** Where the cover comes from: manual upload, ID3 tags of the file, or Cover Art Archive. */
  coverSource?: 'upload' | 'id3' | 'web';
  /** Grows each time the cover is replaced: the image must then be downloaded again. */
  coverVersion?: number;
  /** Id of the track this one is a studio version of. */
  versionOf?: string;
  /** Optional metadata read from the ID3 tags or the file name. */
  artist?: string;
  album?: string;
  /** Length in seconds, computed by ffmpeg at upload. */
  duration?: number;
  createdAt: string;
  /** Private by default (tracks uploaded before sharing have no value). */
  visibility?: 'public' | 'private';
  /** Average of the ratings (0 without any) and how many there are. */
  ratingAvg?: number;
  ratingCount?: number;
  ownerId?: string;
  /** Only in the discover feed, the profiles and the detail. */
  ownerName?: string;
  mine?: boolean;
}

/** GET /api/tracks/:id also returns the precomputed waveform (empty if unavailable). */
export interface TrackDetail extends Track {
  /** One value per slice of the track, from 0 (silence) to 1 (full scale). */
  peaks: number[];
  myRating?: number | null;
  /** The track it was made from, when it still exists and can be listened to. */
  original?: { id: string; title: string };
  /** Friend ids with access, returned to the owner only. */
  sharedWith?: string[];
}
