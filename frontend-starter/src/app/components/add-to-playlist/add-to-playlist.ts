import { Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PlaylistSummary } from '../../shared/models/playlist.model';
import { Track } from '../../shared/models/track.model';
import { PlaylistService } from '../../shared/services/playlist.service';

/**
 * PL2 : bouton « ＋ Playlist » placé à côté d'une piste.
 * La liste de mes playlists est chargée seulement à l'ouverture du menu.
 */
@Component({
  selector: 'app-add-to-playlist',
  imports: [RouterLink],
  templateUrl: './add-to-playlist.html',
  styleUrl: './add-to-playlist.css',
})
export class AddToPlaylistComponent {
  private readonly playlists = inject(PlaylistService);
  private readonly snackBar = inject(MatSnackBar);

  readonly track = input.required<Track>();

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly items = signal<PlaylistSummary[]>([]);
  readonly error = signal('');

  toggle(): void {
    if (this.open()) {
      this.open.set(false);
      return;
    }
    this.open.set(true);
    this.loading.set(true);
    this.error.set('');

    // 20 = limite maximale de la route ; suffisant pour choisir une playlist.
    this.playlists.list(1, 20).subscribe({
      next: (page) => {
        this.items.set(page.items);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('[AddToPlaylist] Playlists impossibles à charger', error);
        this.loading.set(false);
        this.error.set('Impossible de charger vos playlists.');
      },
    });
  }

  add(playlist: PlaylistSummary): void {
    this.saving.set(true);
    this.playlists.addTrack(playlist.id, this.track().id).subscribe({
      next: () => {
        console.debug('[AddToPlaylist] Morceau ajouté', this.track().id, playlist.id);
        this.saving.set(false);
        this.open.set(false);
        this.snackBar.open(`Ajouté à « ${playlist.name} ».`, 'OK', { duration: 3000 });
      },
      error: (error) => {
        console.error('[AddToPlaylist] Ajout impossible', error);
        this.saving.set(false);
        this.error.set(error.error?.message ?? 'Impossible d\'ajouter ce morceau.');
      },
    });
  }
}
