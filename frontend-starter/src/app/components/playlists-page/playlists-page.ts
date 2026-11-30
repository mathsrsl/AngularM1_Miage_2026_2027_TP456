import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PlaylistSummary } from '../../shared/models/playlist.model';
import { PlaylistService } from '../../shared/services/playlist.service';

/** Mes playlists (PL1, PL5) : liste paginée et création. */
@Component({
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './playlists-page.html',
  styleUrl: './playlists-page.css',
})
export class PlaylistsPageComponent implements OnInit {
  private readonly playlists = inject(PlaylistService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  readonly items = signal<PlaylistSummary[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly creating = signal(false);
  readonly createError = signal('');

  // Mêmes règles que le serveur, qui revalide de toute façon.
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

  ngOnInit(): void {
    this.load(1);
  }

  load(page: number): void {
    this.loading.set(true);
    this.error.set('');
    this.playlists.list(page).subscribe({
      next: (result) => {
        this.items.set(result.items);
        this.page.set(result.page);
        this.pages.set(result.pages);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('[PlaylistsPage] Chargement impossible', error);
        this.loading.set(false);
        this.error.set('Impossible de charger vos playlists.');
      },
    });
  }

  create(): void {
    const { name, description, visibility } = this.form.getRawValue();
    if (this.form.invalid || !name.trim()) {
      this.form.markAllAsTouched();
      return;
    }

    this.creating.set(true);
    this.createError.set('');
    this.playlists.create({ name: name.trim(), description: description.trim(), visibility }).subscribe({
      next: (playlist) => {
        console.debug('[PlaylistsPage] Playlist créée', playlist.id);
        this.creating.set(false);
        this.form.reset();
        this.snackBar.open(`Playlist « ${playlist.name} » créée.`, 'OK', { duration: 3000 });
        void this.router.navigate(['/playlists', playlist.id]);
      },
      error: (error) => {
        console.error('[PlaylistsPage] Création impossible', error);
        this.creating.set(false);
        this.createError.set(error.error?.message ?? 'Impossible de créer la playlist.');
      },
    });
  }
}
