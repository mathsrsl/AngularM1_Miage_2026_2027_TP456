import { PublicUser } from './public-user.model';
import { Track } from './track.model';

/** Playlist dans une liste (sans le détail des morceaux). */
export interface PlaylistSummary {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  visibility: 'private' | 'public';
  trackCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Morceau d'une playlist. Un morceau supprimé ou devenu inaccessible a
 * `available: false` et `track: null` ; son `trackId` sert seulement à réordonner.
 */
export interface PlaylistItem {
  position: number;
  available: boolean;
  trackId: string;
  track: Track | null;
}

/** Détail d'une playlist : résumé, auteur public et morceaux dans l'ordre. */
export interface PlaylistDetail extends PlaylistSummary {
  owner: PublicUser | null;
  tracks: PlaylistItem[];
}

/** Champs envoyés à la création ou à la modification. */
export interface PlaylistInput {
  name?: string;
  description?: string;
  visibility?: 'private' | 'public';
}
