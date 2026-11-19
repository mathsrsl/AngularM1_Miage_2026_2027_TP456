import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import { PlaylistDetail, PlaylistInput, PlaylistSummary } from '../models/playlist.model';

/** Appels HTTP des playlists (§5.2). */
@Injectable({ providedIn: 'root' })
export class PlaylistService {
  private readonly http = inject(HttpClient);

  /** Mes playlists, paginées. */
  list(page = 1, limit = 10) {
    return this.http.get<Page<PlaylistSummary>>('/api/playlists', { params: { page, limit } });
  }

  /** PL1 : création (privée par défaut côté serveur). */
  create(input: PlaylistInput) {
    return this.http.post<PlaylistDetail>('/api/playlists', input);
  }

  get(id: string) {
    return this.http.get<PlaylistDetail>(`/api/playlists/${id}`);
  }

  /** PL1, PL5 : renommer, changer la description ou la visibilité. */
  update(id: string, changes: PlaylistInput) {
    return this.http.patch<PlaylistDetail>(`/api/playlists/${id}`, changes);
  }

  delete(id: string) {
    return this.http.delete<void>(`/api/playlists/${id}`);
  }

  /** PL2 : ajoute un morceau en fin de playlist. */
  addTrack(id: string, trackId: string) {
    return this.http.post<PlaylistDetail>(`/api/playlists/${id}/tracks`, { trackId });
  }

  /** PL2 : retire le morceau à cette position (comptée à partir de 0). */
  removeTrack(id: string, position: number) {
    return this.http.delete<PlaylistDetail>(`/api/playlists/${id}/tracks/${position}`);
  }

  /** PL3 : envoie les mêmes morceaux dans le nouvel ordre. */
  reorder(id: string, trackIds: string[]) {
    return this.http.put<PlaylistDetail>(`/api/playlists/${id}/order`, { trackIds });
  }

  /** PL5 : playlists publiques d'un utilisateur (profil public). */
  publicOf(userId: string) {
    return this.http.get<{ items: PlaylistSummary[] }>(`/api/users/${userId}/playlists`);
  }
}
