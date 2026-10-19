import { PublicUser } from './public-user.model';
import { Track } from './track.model';

/** Profil public (U8) : données publiques de l'utilisateur et ses pistes publiques. */
export interface PublicProfile extends PublicUser {
  tracks: Track[];
}
