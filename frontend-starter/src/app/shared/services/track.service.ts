import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import { Track, TrackUpload } from '../models/track.model';
import { RecentTrack } from '../models/recent-track.model';

/** Encapsulates all HTTP operations for backing tracks. */
@Injectable({ providedIn: 'root' })
export class TrackService {
  private readonly http = inject(HttpClient);

  list(page = 1, limit = 5) {
    return this.http.get<Page<Track>>('/api/tracks', {
      params: { page, limit },
    });
  }

  upload(upload: TrackUpload) {
    const body = new FormData();
    body.append('audio', upload.audio);
    body.append('title', upload.title);
    body.append('description', upload.description);
    body.append('tags', JSON.stringify(upload.tags));
    body.append('visibility', upload.visibility);
    if (upload.duration !== null && Number.isFinite(upload.duration)) {
      body.append('duration', String(upload.duration));
    }
    if (upload.cover) body.append('cover', upload.cover);

    return this.http.post<Track>('/api/tracks', body, {
      reportProgress: true,
      observe: 'events',
    });
  }

  audio(id: string) {
    return this.http.get(`/api/tracks/${id}/audio`, {
      responseType: 'blob',
    });
  }

  cover(id: string) {
    return this.http.get(`/api/tracks/${id}/cover`, {
      responseType: 'blob',
    });
  }

  download(id: string) {
    return this.http.get(`/api/tracks/${id}/download`, {
      responseType: 'blob',
      observe: 'response',
    });
  }

  delete(id: string) {
    return this.http.delete(`/api/tracks/${id}`);
  }

  /** Derniers fichiers publics de tous les utilisateurs (F10). */
  recent(limit = 10) {
    return this.http.get<{ items: RecentTrack[] }>('/api/tracks/recent', {
      params: { limit },
    });
  }
}
