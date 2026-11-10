import { PublicUser } from './public-user.model';
import { Track } from './track.model';

/** Piste publique récente (F10) avec son auteur, sans e-mail. */
export interface RecentTrack {
  track: Track;
  owner: PublicUser;
}
