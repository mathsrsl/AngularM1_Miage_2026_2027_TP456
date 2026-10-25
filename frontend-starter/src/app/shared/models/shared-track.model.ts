import { PublicUser } from './public-user.model';
import { Track } from './track.model';

export interface SharedTrack extends Track {
  owner: PublicUser | null;
  sharedAt: string;
}
