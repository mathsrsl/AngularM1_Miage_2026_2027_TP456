import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PlaylistDetail, PlaylistItem } from '../../shared/models/playlist.model';
import { Track } from '../../shared/models/track.model';
import { AuthService } from '../../shared/services/auth.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog';

/**
 * Détail d'une playlist : lecture (PL4) pour tout le monde ; pour le propriétaire,
 * modification (PL1, PL5), retrait (PL2), ordre par glisser-déposer (PL3) et suppression.
 */
@Component({
  imports: [ReactiveFormsModule, RouterLink, CdkDropList, CdkDrag, CdkDragHandle, ConfirmDialogComponent],
  templateUrl: './playlist-detail-page.html',
  styleUrl: './playlist-detail-page.css',
})
export class PlaylistDetailPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly playlists = inject(PlaylistService);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  readonly player = inject(PlayerService);

  readonly playlist = signal<PlaylistDetail | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly saveError = signal('');
  readonly confirmDelete = signal(false);

  /** Seul le propriétaire voit les commandes de modification. */
  readonly isOwner = computed(() => {
    const playlist = this.playlist();
    return Boolean(playlist && playlist.ownerId === this.auth.currentUser()?.id);
  });

  /** PL4 : seuls les morceaux disponibles sont envoyés au lecteur, les autres sont sautés. */
  readonly playableTracks = computed<Track[]>(() =>
    (this.playlist()?.tracks ?? []).filter((item) => item.available && item.track).map((item) => item.track!),
  );

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(60)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    visibility: new FormControl<'private' | 'public'>('private', { nonNullable: true }),
  });

  private get id(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  ngOnInit(): void {
    // Après un rechargement de page, l'utilisateur connecté n'est pas encore connu.
    if (!this.auth.currentUser()) {
      this.auth.profile().subscribe({
        error: (error) => console.error('[PlaylistDetailPage] Profil impossible à lire', error),
      });
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.playlists.get(this.id).subscribe({
      next: (playlist) => {
        console.debug('[PlaylistDetailPage] Playlist reçue', playlist.id);
        this.show(playlist);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('[PlaylistDetailPage] Chargement impossible', error);
        this.loading.set(false);
        this.error.set(error.status === 404 ? 'Playlist introuvable.' : 'Impossible de charger la playlist.');
      },
    });
  }

  /** PL4 : lit toute la playlist, dans l'ordre ou en aléatoire. */
  play(shuffled: boolean): void {
    this.player.playList(this.playableTracks(), shuffled);
  }

  /** PL1, PL5 : nom, description et visibilité. */
  save(): void {
    const { name, description, visibility } = this.form.getRawValue();
    if (this.form.invalid || !name.trim()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.saveError.set('');
    this.playlists.update(this.id, { name: name.trim(), description: description.trim(), visibility }).subscribe({
      next: (playlist) => {
        this.saving.set(false);
        this.show(playlist);
        this.snackBar.open('Playlist enregistrée.', 'OK', { duration: 3000 });
      },
      error: (error) => {
        console.error('[PlaylistDetailPage] Enregistrement impossible', error);
        this.saving.set(false);
        this.saveError.set(error.error?.message ?? 'Impossible d\'enregistrer la playlist.');
      },
    });
  }

  /** PL2 : retire le morceau à cette position. */
  remove(item: PlaylistItem): void {
    this.playlists.removeTrack(this.id, item.position).subscribe({
      next: (playlist) => {
        this.show(playlist);
        this.snackBar.open('Morceau retiré.', 'OK', { duration: 3000 });
      },
      error: (error) => {
        console.error('[PlaylistDetailPage] Retrait impossible', error);
        this.snackBar.open(error.error?.message ?? 'Impossible de retirer ce morceau.', 'Fermer', { duration: 5000 });
        this.load();
      },
    });
  }

  /** PL3 : l'ordre est changé tout de suite à l'écran, puis envoyé au serveur. */
  onDrop(event: CdkDragDrop<unknown>): void {
    const playlist = this.playlist();
    if (!playlist || event.previousIndex === event.currentIndex) return;

    const items = [...playlist.tracks];
    moveItemInArray(items, event.previousIndex, event.currentIndex);
    this.playlist.set({ ...playlist, tracks: items });

    this.playlists.reorder(this.id, items.map((item) => item.trackId)).subscribe({
      next: (updated) => this.show(updated),
      error: (error) => {
        console.error('[PlaylistDetailPage] Réordonnancement impossible', error);
        this.snackBar.open('Impossible d\'enregistrer le nouvel ordre.', 'Fermer', { duration: 5000 });
        this.load();
      },
    });
  }

  /** PL1 : suppression après confirmation dans la modale. */
  deletePlaylist(): void {
    this.confirmDelete.set(false);
    this.playlists.delete(this.id).subscribe({
      next: () => {
        this.snackBar.open('Playlist supprimée.', 'OK', { duration: 3000 });
        void this.router.navigateByUrl('/playlists');
      },
      error: (error) => {
        console.error('[PlaylistDetailPage] Suppression impossible', error);
        this.snackBar.open(error.error?.message ?? 'Impossible de supprimer la playlist.', 'Fermer', {
          duration: 5000,
        });
      },
    });
  }

  private show(playlist: PlaylistDetail): void {
    this.playlist.set(playlist);
    this.form.setValue({
      name: playlist.name,
      description: playlist.description,
      visibility: playlist.visibility,
    });
  }
}
