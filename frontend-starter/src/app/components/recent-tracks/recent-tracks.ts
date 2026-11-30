import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RecentTrack } from '../../shared/models/recent-track.model';
import { TrackService } from '../../shared/services/track.service';
import { PlayerService } from '../../shared/services/player.service';
import { AddToPlaylistComponent } from '../add-to-playlist/add-to-playlist';

/** Liste « Fichiers publics récemment ajoutés » (F10). */
@Component({
  selector: 'app-recent-tracks',
  imports: [RouterLink, AddToPlaylistComponent],
  templateUrl: './recent-tracks.html',
  styleUrl: './recent-tracks.css',
})
export class RecentTracksComponent implements OnInit, OnDestroy {
  private readonly tracks = inject(TrackService);
  readonly player = inject(PlayerService);

  readonly items = signal<RecentTrack[]>([]);
  readonly coverUrls = signal<Record<string, string>>({});
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    this.loading.set(true);
    this.tracks.recent(10).subscribe({
      next: (response) => {
        console.debug('[RecentTracks] Pistes publiques récentes reçues', response.items.length);
        this.items.set(response.items);
        this.loading.set(false);
        for (const item of response.items) {
          if (item.track.hasCover) this.loadCover(item.track.id);
        }
      },
      error: (error) => {
        console.error('[RecentTracks] Chargement impossible', error);
        this.loading.set(false);
        this.error.set('Impossible de charger les pistes publiques récentes.');
      },
    });
  }

  ngOnDestroy(): void {
    // Libère la mémoire des pochettes affichées.
    for (const url of Object.values(this.coverUrls())) URL.revokeObjectURL(url);
  }

  /** La pochette est lue en blob, car une balise <img> seule n'enverrait pas le JWT. */
  private loadCover(trackId: string): void {
    this.tracks.cover(trackId).subscribe({
      next: (blob) => {
        this.coverUrls.update((urls) => ({ ...urls, [trackId]: URL.createObjectURL(blob) }));
      },
      error: (error) => console.error('[RecentTracks] Pochette impossible à lire', trackId, error),
    });
  }
}
