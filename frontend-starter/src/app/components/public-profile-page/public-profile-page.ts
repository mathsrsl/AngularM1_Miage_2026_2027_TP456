import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PublicProfile } from '../../shared/models/public-profile.model';
import { PlaylistSummary } from '../../shared/models/playlist.model';
import { UserService } from '../../shared/services/user.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { AddToPlaylistComponent } from '../add-to-playlist/add-to-playlist';

/** Profil public d'un utilisateur (U8) : nom, avatar, pistes publiques et playlists publiques (PL5). */
@Component({
  imports: [RouterLink, AddToPlaylistComponent],
  templateUrl: './public-profile-page.html',
  styleUrl: './public-profile-page.css',
})
export class PublicProfilePageComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly users = inject(UserService);
  private readonly playlists = inject(PlaylistService);

  readonly profile = signal<PublicProfile | null>(null);
  readonly avatarUrl = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly publicPlaylists = signal<PlaylistSummary[]>([]);

  ngOnInit(): void {
    const userId = this.route.snapshot.paramMap.get('id') ?? '';
    this.loading.set(true);

    // PL5 : une playlist publique est visible sur le profil de son auteur.
    this.playlists.publicOf(userId).subscribe({
      next: (response) => this.publicPlaylists.set(response.items),
      error: (error) => console.error('[PublicProfilePage] Playlists publiques impossibles à lire', error),
    });

    this.users.publicProfile(userId).subscribe({
      next: (profile) => {
        console.debug('[PublicProfilePage] Profil reçu', profile.id);
        this.profile.set(profile);
        this.loading.set(false);
        if (profile.hasAvatar) this.loadAvatar(profile.id);
      },
      error: (error) => {
        console.error('[PublicProfilePage] Profil impossible à lire', error);
        this.loading.set(false);
        this.error.set(
          error.status === 404 ? 'Utilisateur introuvable.' : 'Impossible de charger ce profil.',
        );
      },
    });
  }

  ngOnDestroy(): void {
    // Libère la mémoire de l'image affichée.
    const url = this.avatarUrl();
    if (url) URL.revokeObjectURL(url);
  }

  /** Affiche une durée en secondes sous la forme m:ss. */
  formatDuration(seconds: number | null): string {
    if (seconds === null) return '';
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  /** L'avatar est lu en blob, car une balise <img> seule n'enverrait pas le JWT. */
  private loadAvatar(userId: string): void {
    this.users.avatar(userId).subscribe({
      next: (blob) => this.avatarUrl.set(URL.createObjectURL(blob)),
      error: (error) => console.error('[PublicProfilePage] Avatar impossible à lire', error),
    });
  }
}
