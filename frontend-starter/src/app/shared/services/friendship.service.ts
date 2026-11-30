import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { PublicUser } from '../models/public-user.model';
import { FriendshipRequests } from '../models/friendship.model';

@Injectable({ providedIn: 'root' })
export class FriendshipService {
  private readonly http = inject(HttpClient);

  list() {
    return this.http.get<{ items: PublicUser[] }>('/api/friends');
  }

  requests() {
    return this.http.get<FriendshipRequests>('/api/friends/requests');
  }

  sendRequest(recipientId: string) {
    return this.http.post<{ id: string; status: 'pending' }>('/api/friends/requests', { recipientId });
  }

  respond(requestId: string, status: 'accepted' | 'declined') {
    return this.http.patch<{ id: string; status: 'accepted' | 'declined' }>(
      `/api/friends/requests/${requestId}`,
      { status },
    );
  }

  remove(userId: string) {
    return this.http.delete(`/api/friends/${userId}`);
  }
}
