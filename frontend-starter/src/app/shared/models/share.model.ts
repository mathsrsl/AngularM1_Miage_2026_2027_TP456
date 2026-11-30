import { PublicUser } from './public-user.model';

export interface TrackShare {
  user: PublicUser;
  createdAt: string;
}

export interface TrackShares {
  items: TrackShare[];
}

export interface ShareResult {
  createdCount: number;
  recipientCount: number;
}
