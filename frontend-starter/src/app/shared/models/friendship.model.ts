import { PublicUser } from './public-user.model';

export interface FriendshipRequest {
  id: string;
  createdAt: string;
  user: PublicUser | null;
}

export interface FriendshipRequests {
  incoming: FriendshipRequest[];
  outgoing: FriendshipRequest[];
}
