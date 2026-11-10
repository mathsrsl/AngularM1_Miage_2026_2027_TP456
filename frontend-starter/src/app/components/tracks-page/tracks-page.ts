import { Component, inject, signal, OnDestroy, ViewChild, ElementRef, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpEventType } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Track } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';
import { FriendshipService } from '../../shared/services/friendship.service';
import { ShareService } from '../../shared/services/share.service';
import { PublicUser } from '../../shared/models/public-user.model';
import { TrackShare } from '../../shared/models/share.model';
import { trackTagsValidator } from '../../shared/validators/track-upload.validators';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog';
import { RecentTracksComponent } from '../recent-tracks/recent-tracks';

const AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
]);
const COVER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const AUDIO_MAX_SIZE = 25 * 1024 * 1024;
const COVER_MAX_SIZE = 2 * 1024 * 1024;

@Component({
  imports: [ReactiveFormsModule, RouterLink, ConfirmDialogComponent, RecentTracksComponent],
  templateUrl: './tracks-page.html',
  styleUrl: './tracks-page.css',
})
export class TracksPageComponent implements OnDestroy {
  private readonly service = inject(TrackService);
  private readonly friendshipService = inject(FriendshipService);
  private readonly shareService = inject(ShareService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('audioInput') audioInput?: ElementRef<HTMLInputElement>;
  @ViewChild('coverInput') coverInput?: ElementRef<HTMLInputElement>;
  @ViewChild('audioPlayer') audioPlayer?: ElementRef<HTMLAudioElement>;
  private durationObjectUrl: string | null = null;

  readonly deletingId = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);
  readonly sharingTrackId = signal<string | null>(null);
  readonly shareFriends = signal<PublicUser[]>([]);
  readonly trackShares = signal<TrackShare[]>([]);
  readonly selectedShareIds = signal<string[]>([]);
  readonly shareLoading = signal(false);
  readonly shareSaving = signal(false);
  readonly shareError = signal('');

  readonly tracks = signal<Track[]>([]);
  readonly coverUrls = signal<Record<string, string>>({});
  private readonly coverObjectUrls = new Map<string, string>();
  private readonly coverRequests = new Set<string>();
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly loading = signal(false);
  readonly error = signal('');
  
  readonly uploading = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  readonly uploadError = signal('');
  readonly uploadSuccess = signal('');
  readonly audioFileError = signal('');
  readonly coverFileError = signal('');
  readonly selectedAudio = signal<File | null>(null);
  readonly selectedCover = signal<File | null>(null);
  readonly coverPreviewUrl = signal<string | null>(null);
  readonly draggingAudio = signal(false);
  
  readonly playingTrack = signal<Track | null>(null);
  private readonly audioTrackId = signal<string | null>(null);
  readonly audioUrl = signal('');
  readonly audioError = signal('');
  
  readonly uploadForm = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
    tags: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(309), trackTagsValidator],
    }),
    visibility: new FormControl<'private' | 'public'>('private', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    duration: new FormControl<number | null>(null, [Validators.min(0)]),
  });

  constructor() {
    this.load();
  }

  ngOnDestroy(): void {
    // evite les fuites de mémoire (Memory Leak) si composant détruit pendant qu'une piste est en mémoire
    const currentUrl = this.audioUrl();
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
    }
    this.releaseDurationObjectUrl();
    this.revokeCoverPreview();
    for (const url of this.coverObjectUrls.values()) URL.revokeObjectURL(url);
    this.coverObjectUrls.clear();
  }

  chooseAudio(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectAudio(input.files?.[0] ?? null);
  }

  private selectAudio(file: File | null): void {
    if (!file) return;
    this.uploadError.set('');
    this.uploadSuccess.set('');
    this.uploadProgress.set(null);

    if (!AUDIO_TYPES.has(file.type)) {
      this.clearAudio();
      this.audioFileError.set('Format accepté : MP3, WAV, OGG ou M4A.');
      if (this.audioInput) this.audioInput.nativeElement.value = '';
      return;
    }

    if (file.size > AUDIO_MAX_SIZE) {
      this.clearAudio();
      this.audioFileError.set('Le fichier audio ne doit pas dépasser 25 Mo.');
      if (this.audioInput) this.audioInput.nativeElement.value = '';
      return;
    }

    const previousFile = this.selectedAudio();
    const currentTitle = this.uploadForm.controls.title.value.trim();
    if (!currentTitle || (previousFile && currentTitle === previousFile.name)) {
      this.uploadForm.controls.title.setValue(file.name);
    }
    this.selectedAudio.set(file);
    this.audioFileError.set('');
    this.uploadForm.controls.duration.setValue(null);
    this.readAudioDuration(file);
    console.debug('[TracksPage] Fichier sélectionné', file.name);
  }

  chooseCover(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectCover(input.files?.[0] ?? null);
  }

  private selectCover(file: File | null): void {
    if (!file) return;
    this.uploadError.set('');
    this.uploadSuccess.set('');

    if (!COVER_TYPES.has(file.type)) {
      this.clearCover();
      this.coverFileError.set('Format accepté : PNG, JPEG ou WebP.');
      if (this.coverInput) this.coverInput.nativeElement.value = '';
      return;
    }
    if (file.size > COVER_MAX_SIZE) {
      this.clearCover();
      this.coverFileError.set("La pochette ne doit pas dépasser 2 Mo.");
      if (this.coverInput) this.coverInput.nativeElement.value = '';
      return;
    }

    this.revokeCoverPreview();
    this.selectedCover.set(file);
    this.coverFileError.set('');
    this.coverPreviewUrl.set(URL.createObjectURL(file));
  }

  onAudioDragOver(event: DragEvent): void {
    event.preventDefault();
    this.draggingAudio.set(true);
  }

  onAudioDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.draggingAudio.set(false);
  }

  onAudioDrop(event: DragEvent): void {
    event.preventDefault();
    this.draggingAudio.set(false);
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    if (files.length > 1) {
      this.audioFileError.set('Déposez un seul fichier audio à la fois.');
      return;
    }
    this.selectAudio(files[0]);
  }

  clearAudio(): void {
    const currentAudio = this.selectedAudio();
    if (currentAudio && this.uploadForm.controls.title.value === currentAudio.name) {
      this.uploadForm.controls.title.setValue('');
    }
    this.selectedAudio.set(null);
    this.releaseDurationObjectUrl();
    this.uploadForm.controls.duration.setValue(null);
    this.audioFileError.set('');
    if (this.audioInput) this.audioInput.nativeElement.value = '';
  }

  clearCover(): void {
    this.selectedCover.set(null);
    this.coverFileError.set('');
    this.revokeCoverPreview();
    if (this.coverInput) this.coverInput.nativeElement.value = '';
  }

  private revokeCoverPreview(): void {
    const currentUrl = this.coverPreviewUrl();
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    this.coverPreviewUrl.set(null);
  }

  private readAudioDuration(file: File): void {
    this.releaseDurationObjectUrl();
    const objectUrl = URL.createObjectURL(file);
    this.durationObjectUrl = objectUrl;
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const releaseUrl = () => {
      URL.revokeObjectURL(objectUrl);
      if (this.durationObjectUrl === objectUrl) this.durationObjectUrl = null;
    };

    audio.onloadedmetadata = () => {
      if (this.selectedAudio() === file && Number.isFinite(audio.duration) && audio.duration >= 0) {
        this.uploadForm.controls.duration.setValue(Math.round(audio.duration * 100) / 100);
      }
      releaseUrl();
    };
    audio.onerror = () => {
      if (this.selectedAudio() === file) this.uploadForm.controls.duration.setValue(null);
      releaseUrl();
    };
    audio.src = objectUrl;
  }

  private releaseDurationObjectUrl(): void {
    if (!this.durationObjectUrl) return;
    URL.revokeObjectURL(this.durationObjectUrl);
    this.durationObjectUrl = null;
  }

  formatDuration(duration: number): string {
    const minutes = Math.floor(duration / 60);
    const seconds = Math.floor(duration % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  load(): void {
    this.loading.set(true);
    this.error.set(''); // reset l'erreur au chargement
    this.service.list(this.page()).subscribe({
      next: (response) => {
        console.debug('[TracksPage] Pistes chargées', response.items.length);
        this.tracks.set(response.items);
        this.loadCovers(response.items);
        this.pages.set(response.pages);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('[TracksPage] Chargement impossible', err);
        this.error.set('Impossible de charger les pistes. Veuillez réessayer plus tard.');
        this.loading.set(false);
      },
    });
  }

  go(page: number): void {
    this.page.set(page);
    this.load();
  }

  upload(): void {
    this.uploadError.set('');
    this.uploadSuccess.set('');
    this.uploadForm.markAllAsTouched();

    const currentFile = this.selectedAudio();
    if (!currentFile) {
      if (!this.audioFileError()) this.audioFileError.set('Sélectionnez un fichier audio.');
      return;
    }
    if (this.audioFileError()) return;
    if (this.coverFileError()) return;
    if (this.uploadForm.invalid) return;

    const currentCover = this.selectedCover();
    const totalSize = currentFile.size + (currentCover?.size ?? 0);
    const formValue = this.uploadForm.getRawValue();
    const tags = formValue.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    this.uploading.set(true);
    this.uploadProgress.set(0);

    this.service.upload({
      audio: currentFile,
      title: formValue.title.trim(),
      description: formValue.description.trim(),
      tags,
      visibility: formValue.visibility,
      duration: formValue.duration,
      cover: currentCover,
    }).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const total = (event.total && event.total > 0) ? event.total : totalSize;
          const progress = total > 0 ? Math.min(100, Math.round((100 * event.loaded) / total)) : 0;
          this.uploadProgress.set(progress);
          this.cdr.markForCheck();
        } else if (event.type === HttpEventType.ResponseHeader) {
          this.uploadProgress.set(100);
          this.cdr.markForCheck();
        } else if (event.type === HttpEventType.Response) {
          const track = event.body;
          console.debug('[TracksPage] Piste envoyée', track?.id);
          this.clearAudio();
          this.clearCover();
          this.uploadForm.reset({ title: '', description: '', tags: '', visibility: 'private', duration: null });
          this.uploadSuccess.set('Piste importée avec succès.');
          this.uploading.set(false);
          this.uploadProgress.set(null);
          this.cdr.markForCheck();
          this.page.set(1);
          this.load();
        }
      },
      error: (err) => {
        console.error('[TracksPage] Envoi impossible', err);
        this.uploadError.set(err.error?.message ?? "Erreur lors de l'envoi du fichier.");
        this.uploading.set(false);
        this.uploadProgress.set(null);
        this.cdr.markForCheck();
      }
    });
  }

  durationLabel(track: Track): string | null {
    return track.duration === null ? null : this.formatDuration(track.duration);
  }

  fileSizeLabel(size: number): string {
    return Number.isFinite(size) && size >= 0 ? `${(size / 1024 / 1024).toFixed(2)} Mo` : '—';
  }

  dateLabel(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR');
  }

  coverUrl(track: Track): string {
    return this.coverUrls()[track.id] ?? '/track-cover-placeholder.svg';
  }

  private loadCovers(items: Track[]): void {
    const visibleIds = new Set(items.map((track) => track.id));
    for (const [id, url] of this.coverObjectUrls) {
      if (!visibleIds.has(id)) {
        URL.revokeObjectURL(url);
        this.coverObjectUrls.delete(id);
      }
    }
    this.coverUrls.set(Object.fromEntries(this.coverObjectUrls));

    for (const track of items) {
      if (!track.hasCover || this.coverObjectUrls.has(track.id) || this.coverRequests.has(track.id)) continue;

      this.coverRequests.add(track.id);
      this.service.cover(track.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (blob) => {
          this.coverRequests.delete(track.id);
          if (!blob.size || !blob.type.startsWith('image/')) {
            console.warn('[TracksPage] Pochette reçue invalide', track.id, blob.type);
            return;
          }

          const url = URL.createObjectURL(blob);
          if (!this.tracks().some((item) => item.id === track.id)) {
            URL.revokeObjectURL(url);
            return;
          }
          this.coverObjectUrls.set(track.id, url);
          this.coverUrls.set(Object.fromEntries(this.coverObjectUrls));
        },
        error: (err) => {
          this.coverRequests.delete(track.id);
          console.warn('[TracksPage] Pochette indisponible, SVG utilisé', track.id, err.status);
        },
      });
    }
  }

  togglePlayback(track: Track): void {
    if (this.audioTrackId() === track.id && this.audioUrl()) {
      const player = this.audioPlayer?.nativeElement;
      if (player?.paused) {
        void player.play().catch((error: unknown) => {
          console.error('[TracksPage] Reprise impossible', error);
          this.audioError.set('Impossible de reprendre ce morceau.');
        });
      } else {
        player?.pause();
      }
      return;
    }
    this.play(track);
  }

  onPlaybackStarted(): void {
    const track = this.tracks().find((item) => item.id === this.audioTrackId());
    if (track) this.playingTrack.set(track);
    this.audioError.set('');
  }

  onPlaybackPaused(): void {
    this.playingTrack.set(null);
  }

  onPlaybackEnded(): void {
    this.playingTrack.set(null);
    this.audioTrackId.set(null);
  }

  download(track: Track): void {
    if (this.downloadingId()) return;
    this.downloadingId.set(track.id);

    this.service.download(track.id).subscribe({
      next: (response) => {
        const blob = response.body;
        if (!blob) {
          this.snackBar.open('Le fichier téléchargé est vide.', 'Fermer', { duration: 4000 });
          this.downloadingId.set(null);
          return;
        }

        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = this.downloadFilename(
          response.headers.get('Content-Disposition'),
          track.originalName,
        );
        anchor.hidden = true;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

        this.snackBar.open('Téléchargement lancé.', 'OK', { duration: 2500 });
        this.downloadingId.set(null);
      },
      error: (err) => {
        console.error('[TracksPage] Téléchargement impossible', err);
        const message = err.status === 404
          ? 'Fichier introuvable ou accès refusé.'
          : 'Impossible de télécharger ce fichier.';
        this.snackBar.open(message, 'Fermer', { duration: 5000 });
        this.downloadingId.set(null);
      },
    });
  }

  private downloadFilename(contentDisposition: string | null, fallback: string): string {
    let name = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]?.trim();
    if (name) {
      try {
        name = decodeURIComponent(name.replace(/^"|"$/g, ''));
      } catch {
        name = undefined;
      }
    }
    name ??= contentDisposition?.match(/filename="?([^";]+)"?/i)?.[1];
    const safeName = (name ?? fallback)
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      ?.replace(/[\u0000-\u001f\u007f]/g, '_')
      .trim();
    return safeName || 'piste-audio';
  }

  toggleSharePanel(track: Track): void {
    if (this.sharingTrackId() === track.id) {
      this.sharingTrackId.set(null);
      return;
    }
    this.sharingTrackId.set(track.id);
    this.selectedShareIds.set([]);
    this.shareError.set('');
    this.shareLoading.set(true);
    let completed = 0;
    const finish = () => {
      completed += 1;
      if (completed === 2) this.shareLoading.set(false);
    };

    this.friendshipService.list().subscribe({
      next: (response) => this.shareFriends.set(response.items),
      error: (err) => {
        console.error('[TracksPage] Amis impossibles à charger pour le partage', err);
        this.shareError.set('Impossible de charger vos amis.');
        finish();
      },
      complete: finish,
    });
    this.refreshTrackShares(track, finish);
  }

  toggleShareRecipient(userId: string, event: Event): void {
    const selected = new Set(this.selectedShareIds());
    if ((event.target as HTMLInputElement).checked) selected.add(userId);
    else selected.delete(userId);
    this.selectedShareIds.set([...selected]);
  }

  isSharedWith(userId: string): boolean {
    return this.trackShares().some((share) => share.user.id === userId);
  }

  shareSelected(track: Track): void {
    const recipientIds = this.selectedShareIds();
    if (!recipientIds.length) {
      this.shareError.set('Sélectionnez au moins un ami.');
      return;
    }
    this.shareSaving.set(true);
    this.shareError.set('');
    this.shareService.share(track.id, recipientIds).subscribe({
      next: (response) => {
        this.shareSaving.set(false);
        this.selectedShareIds.set([]);
        this.snackBar.open(
          response.createdCount
            ? `Piste partagée avec ${response.createdCount} ami(s).`
            : 'Ces amis ont déjà accès à la piste.',
          'OK',
          { duration: 3500 },
        );
        this.refreshTrackShares(track);
      },
      error: (err) => {
        console.error('[TracksPage] Partage impossible', err);
        this.shareSaving.set(false);
        this.shareError.set(err.error?.message ?? 'Impossible de partager cette piste.');
      },
    });
  }

  revokeShare(track: Track, share: TrackShare): void {
    this.shareService.revoke(track.id, share.user.id).subscribe({
      next: () => {
        this.snackBar.open('Partage arrêté.', 'OK', { duration: 3000 });
        this.refreshTrackShares(track);
      },
      error: (err) => {
        console.error('[TracksPage] Révocation du partage impossible', err);
        this.shareError.set(err.error?.message ?? 'Impossible d’arrêter ce partage.');
      },
    });
  }

  revokeAllShares(track: Track): void {
    if (!confirm(`Arrêter tous les partages de « ${track.title} » ?`)) return;
    this.shareService.revokeAll(track.id).subscribe({
      next: () => {
        this.trackShares.set([]);
        this.snackBar.open('Tous les partages ont été arrêtés.', 'OK', { duration: 3000 });
      },
      error: (err) => {
        console.error('[TracksPage] Révocation des partages impossible', err);
        this.shareError.set(err.error?.message ?? 'Impossible d’arrêter les partages.');
      },
    });
  }

  private refreshTrackShares(track: Track, complete?: () => void): void {
    this.shareService.listForTrack(track.id).subscribe({
      next: (response) => this.trackShares.set(response.items),
      error: (err) => {
        console.error('[TracksPage] Destinataires impossibles à charger', err);
        this.shareError.set('Impossible de charger les personnes ayant accès.');
        complete?.();
      },
      complete,
    });
  }

  play(track: Track): void {
    this.audioError.set('');
    this.playingTrack.set(track);
    this.audioTrackId.set(track.id);
    
    this.service.audio(track.id).subscribe({
      next: (blob) => {
        console.debug('[TracksPage] Audio chargé', track.id);
        const previousUrl = this.audioUrl();
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        this.audioUrl.set(URL.createObjectURL(blob));
      },
      error: (err) => {
        console.error('[TracksPage] Lecture impossible', err);
        this.audioError.set("Impossible de lire ce morceau.");
        this.playingTrack.set(null);
        this.audioTrackId.set(null);
      },
    });
  }

  // Piste en attente de confirmation dans la modale (F4).
  readonly pendingDelete = signal<Track | null>(null);

  askDelete(track: Track): void { this.pendingDelete.set(track); }

  confirmDelete(): void {
    const track = this.pendingDelete();
    this.pendingDelete.set(null);
    if (track) this.remove(track);
  }

  remove(track: Track): void {
    // avoid double click
    if (this.deletingId()) return;
    this.deletingId.set(track.id);

    this.service.delete(track.id).subscribe({
      next: () => {
        this.snackBar.open('Piste supprimée.', 'OK', { duration: 3000 });
        // Si était en lecture -> arrête le lecteur
        if (this.playingTrack()?.id === track.id) {
          const url = this.audioUrl();
          if (url) URL.revokeObjectURL(url);
          this.audioUrl.set('');
          this.playingTrack.set(null);
          this.audioTrackId.set(null);
        }
        this.deletingId.set(null);
        this.load();
      },
      error: (err) => {
        console.error('[TracksPage] Suppression impossible', err);
        const message = err.status === 404
          ? 'Cette piste n\'existe plus.'
          : err.error?.message ?? 'Erreur lors de la suppression.';
        this.snackBar.open(message, 'Fermer', { duration: 5000 });
        this.deletingId.set(null);
        // 404 = piste existe plus, on recharge la liste pour nettoyer
        if (err.status === 404) this.load();
      },
    });
  }
}
