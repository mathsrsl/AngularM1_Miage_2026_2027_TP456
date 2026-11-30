import { Component, DestroyRef, ElementRef, inject, OnDestroy, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Page } from '../../shared/models/page.model';
import { SharedTrack } from '../../shared/models/shared-track.model';
import { ShareService } from '../../shared/services/share.service';
import { TrackService } from '../../shared/services/track.service';

@Component({
  templateUrl: './shared-tracks-page.html',
  styleUrl: './shared-tracks-page.css',
})
export class SharedTracksPageComponent implements OnDestroy {
  private readonly shares = inject(ShareService);
  private readonly tracksService = inject(TrackService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('audioPlayer') audioPlayer?: ElementRef<HTMLAudioElement>;

  readonly tracks = signal<SharedTrack[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly audioUrl = signal('');
  readonly loadedTrackId = signal<string | null>(null);
  readonly playingTrackId = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);
  readonly coverUrls = signal<Record<string, string>>({});
  private readonly coverObjectUrls = new Map<string, string>();
  private currentAudioUrl: string | null = null;

  constructor() {
    this.load(1);
  }

  ngOnDestroy(): void {
    if (this.currentAudioUrl) URL.revokeObjectURL(this.currentAudioUrl);
    for (const url of this.coverObjectUrls.values()) URL.revokeObjectURL(url);
    this.coverObjectUrls.clear();
  }

  load(page: number): void {
    this.loading.set(true);
    this.error.set('');
    this.shares.received(page).subscribe({
      next: (response: Page<SharedTrack>) => {
        this.tracks.set(response.items);
        this.page.set(response.page);
        this.pages.set(response.pages);
        this.total.set(response.total);
        this.loadCovers(response.items);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('[SharedTracksPage] Pistes partagées impossibles à charger', err);
        this.error.set('Impossible de charger les pistes partagées avec vous.');
        this.loading.set(false);
      },
    });
  }

  coverUrl(track: SharedTrack): string {
    return this.coverUrls()[track.id] ?? '/track-cover-placeholder.svg';
  }

  togglePlayback(track: SharedTrack): void {
    if (this.loadedTrackId() === track.id && this.audioUrl()) {
      const player = this.audioPlayer?.nativeElement;
      if (player?.paused) {
        void player.play().catch((error: unknown) => {
          console.error('[SharedTracksPage] Reprise impossible', error);
          this.snackBar.open('Impossible de reprendre ce morceau.', 'Fermer', { duration: 4000 });
        });
      } else {
        player?.pause();
      }
      return;
    }

    this.tracksService.audio(track.id).subscribe({
      next: (blob) => {
        if (this.currentAudioUrl) URL.revokeObjectURL(this.currentAudioUrl);
        this.currentAudioUrl = URL.createObjectURL(blob);
        this.audioUrl.set(this.currentAudioUrl);
        this.loadedTrackId.set(track.id);
        this.playingTrackId.set(track.id);
      },
      error: (err) => {
        console.error('[SharedTracksPage] Lecture impossible', err);
        this.snackBar.open('Cette piste n’est plus accessible.', 'Fermer', { duration: 5000 });
      },
    });
  }

  onPlaybackStarted(): void {
    this.playingTrackId.set(this.loadedTrackId());
  }

  onPlaybackPaused(): void {
    this.playingTrackId.set(null);
  }

  onPlaybackEnded(): void {
    this.playingTrackId.set(null);
    this.loadedTrackId.set(null);
  }

  download(track: SharedTrack): void {
    if (this.downloadingId()) return;
    this.downloadingId.set(track.id);
    this.tracksService.download(track.id).subscribe({
      next: (response) => {
        if (!response.body) {
          this.snackBar.open('Le fichier reçu est vide.', 'Fermer', { duration: 4000 });
          this.downloadingId.set(null);
          return;
        }
        const url = URL.createObjectURL(response.body);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = track.originalName || track.title;
        anchor.hidden = true;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.downloadingId.set(null);
      },
      error: (err) => {
        console.error('[SharedTracksPage] Téléchargement impossible', track.id, err.status);
        this.downloadingId.set(null);
        this.snackBar.open(
          err.status === 404 ? 'Le partage a été arrêté ou le fichier est introuvable.' : 'Téléchargement impossible.',
          'Fermer',
          { duration: 5000 },
        );
        if (err.status === 404) this.load(this.page());
      },
    });
  }

  formatDuration(duration: number | null): string {
    if (duration === null) return '—';
    const seconds = Math.floor(duration % 60).toString().padStart(2, '0');
    return `${Math.floor(duration / 60)}:${seconds}`;
  }

  formatDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR');
  }

  private loadCovers(items: SharedTrack[]): void {
    const visibleIds = new Set(items.map((track) => track.id));
    for (const [id, url] of this.coverObjectUrls) {
      if (!visibleIds.has(id)) {
        URL.revokeObjectURL(url);
        this.coverObjectUrls.delete(id);
      }
    }
    this.coverUrls.set(Object.fromEntries(this.coverObjectUrls));

    for (const track of items) {
      if (!track.hasCover || this.coverObjectUrls.has(track.id)) continue;
      this.tracksService.cover(track.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (blob) => {
          if (!blob.size || !blob.type.startsWith('image/')) return;
          const url = URL.createObjectURL(blob);
          if (!this.tracks().some((item) => item.id === track.id)) {
            URL.revokeObjectURL(url);
            return;
          }
          this.coverObjectUrls.set(track.id, url);
          this.coverUrls.set(Object.fromEntries(this.coverObjectUrls));
        },
        error: (err) => console.warn('[SharedTracksPage] Pochette partagée indisponible', track.id, err.status),
      });
    }
  }
}
