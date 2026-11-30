import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import { SharedTrack } from '../models/shared-track.model';
import { ShareResult, TrackShares } from '../models/share.model';

@Injectable({ providedIn: 'root' })
export class ShareService {
  private readonly http = inject(HttpClient);

  received(page = 1) {
    return this.http.get<Page<SharedTrack>>(`/api/shares/received?page=${page}`);
  }

  listForTrack(trackId: string) {
    return this.http.get<TrackShares>(`/api/tracks/${trackId}/shares`);
  }

  share(trackId: string, recipientIds: string[]) {
    return this.http.post<ShareResult>(`/api/tracks/${trackId}/shares`, { recipientIds });
  }

  revoke(trackId: string, userId: string) {
    return this.http.delete(`/api/tracks/${trackId}/shares/${userId}`);
  }

  revokeAll(trackId: string) {
    return this.http.delete(`/api/tracks/${trackId}/shares`);
  }
}
