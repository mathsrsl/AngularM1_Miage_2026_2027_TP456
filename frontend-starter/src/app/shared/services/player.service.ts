import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Track } from '../models/track.model';
import { AuthService } from './auth.service';
import { TrackService } from './track.service';

/**
 * Lecteur audio global (L1–L3).
 * Un seul élément Audio pour toute l'application : il vit dans ce service
 * (providedIn: 'root'), donc la lecture continue quand on change de page.
 */
@Injectable({ providedIn: 'root' })
export class PlayerService {
  private readonly tracks = inject(TrackService);
  private readonly auth = inject(AuthService);

  /** Élément audio unique, créé au premier besoin. */
  private audio: HTMLAudioElement | null = null;
  /** URL objet du morceau chargé, révoquée au chargement suivant. */
  private objectUrl: string | null = null;
  /** Évite qu'une réponse HTTP arrivée trop tard remplace un morceau plus récent. */
  private loadingId = 0;
  /** Identifiant du morceau actuellement chargé dans l'élément audio. */
  private loadedTrackId: string | null = null;

  readonly queue = signal<Track[]>([]);
  readonly index = signal(-1);
  readonly playing = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly volume = signal(1);
  readonly muted = signal(false);
  readonly error = signal('');

  /** Morceau en cours, ou null si la file est vide. */
  readonly current = computed<Track | null>(() => this.queue()[this.index()] ?? null);

  constructor() {
    // Déconnexion ou session expirée : on arrête la musique et on vide la file.
    effect(() => {
      if (!this.auth.token()) this.clear();
    });
  }

  /** Vrai si cette piste est en cours de lecture (pour les boutons ▶/⏸ des listes). */
  isPlaying(trackId: string): boolean {
    return this.playing() && this.current()?.id === trackId;
  }

  /** Lit une piste : saute dessus si elle est déjà dans la file, sinon l'insère après le morceau en cours. */
  play(track: Track): void {
    const position = this.queue().findIndex((item) => item.id === track.id);
    if (position !== -1) {
      this.playAt(position);
      return;
    }
    const insertAt = this.index() + 1;
    this.queue.update((queue) => [...queue.slice(0, insertAt), track, ...queue.slice(insertAt)]);
    this.playAt(insertAt);
  }

  /** Bouton ▶/⏸ d'une liste : pause si c'est le morceau en cours, sinon lecture. */
  toggle(track: Track): void {
    if (this.current()?.id === track.id) {
      this.togglePlay();
    } else {
      this.play(track);
    }
  }

  /** Lit le morceau à cette position de la file. */
  playAt(position: number): void {
    const track = this.queue()[position];
    if (!track) return;
    this.index.set(position);
    this.load(track);
  }

  togglePlay(): void {
    const track = this.current();
    if (!track) return;
    // Le morceau en cours n'est pas encore chargé (par exemple après un retrait) : on le charge.
    if (!this.audio || this.loadedTrackId !== track.id) {
      this.load(track);
      return;
    }
    const audio = this.audio;
    if (audio.paused) {
      void audio.play().catch((error: unknown) => {
        console.error('[PlayerService] Reprise impossible', error);
        this.error.set('Impossible de reprendre la lecture.');
      });
    } else {
      audio.pause();
    }
  }

  /** Morceau suivant ; à la fin de la file, la lecture s'arrête. */
  next(): void {
    if (this.index() + 1 < this.queue().length) {
      this.playAt(this.index() + 1);
    } else {
      this.audio?.pause();
    }
  }

  /** Après 3 secondes de lecture, revient au début du morceau ; sinon morceau précédent. */
  previous(): void {
    if (this.currentTime() > 3 || this.index() <= 0) {
      this.seek(0);
      return;
    }
    this.playAt(this.index() - 1);
  }

  seek(seconds: number): void {
    if (!this.audio) return;
    this.audio.currentTime = Math.max(0, seconds);
    this.currentTime.set(this.audio.currentTime);
  }

  /** Volume entre 0 et 1. */
  setVolume(value: number): void {
    const volume = Math.min(1, Math.max(0, value));
    this.volume.set(volume);
    if (this.audio) this.audio.volume = volume;
  }

  toggleMute(): void {
    this.muted.update((muted) => !muted);
    if (this.audio) this.audio.muted = this.muted();
  }

  /** L3 : ajoute la piste juste après le morceau en cours (« à la suite »). */
  playNext(track: Track): void {
    const insertAt = this.index() + 1;
    this.queue.update((queue) => [...queue.slice(0, insertAt), track, ...queue.slice(insertAt)]);
    console.debug('[PlayerService] Ajout à la suite', track.id);
  }

  /** L3 : ajoute la piste en fin de file. */
  addToQueue(track: Track): void {
    this.queue.update((queue) => [...queue, track]);
    console.debug('[PlayerService] Ajout en fin de file', track.id);
  }

  /** L3 : retire le morceau à cette position, en gardant le bon morceau en cours. */
  removeAt(position: number): void {
    const queue = this.queue();
    if (position < 0 || position >= queue.length) return;
    const wasCurrent = position === this.index();
    const wasPlaying = this.playing();

    this.queue.set([...queue.slice(0, position), ...queue.slice(position + 1)]);

    if (position < this.index()) {
      this.index.update((index) => index - 1);
    } else if (wasCurrent) {
      // Le morceau suivant prend la place du morceau retiré.
      if (position < this.queue().length) {
        if (wasPlaying) this.playAt(position);
        else this.stopAudio();
      } else {
        this.stopAudio();
        this.index.set(-1);
      }
    }
  }

  /** L3 : déplace un morceau (glisser-déposer), en gardant le bon morceau en cours. */
  move(from: number, to: number): void {
    const queue = [...this.queue()];
    if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return;
    const [moved] = queue.splice(from, 1);
    queue.splice(to, 0, moved);
    this.queue.set(queue);

    const index = this.index();
    if (from === index) this.index.set(to);
    else if (from < index && to >= index) this.index.set(index - 1);
    else if (from > index && to <= index) this.index.set(index + 1);
  }

  /** Retire toutes les occurrences d'une piste (par exemple après sa suppression). */
  forget(trackId: string): void {
    for (let position = this.queue().length - 1; position >= 0; position--) {
      if (this.queue()[position].id === trackId) this.removeAt(position);
    }
  }

  /** Arrête la lecture et vide la file. */
  clear(): void {
    this.stopAudio();
    this.queue.set([]);
    this.index.set(-1);
  }

  /** Charge le morceau en blob (le JWT est ajouté par l'intercepteur), puis le lance. */
  private load(track: Track): void {
    const audio = this.ensureAudio();
    const loadingId = ++this.loadingId;
    this.error.set('');
    audio.pause();

    this.tracks.audio(track.id).subscribe({
      next: (blob) => {
        if (loadingId !== this.loadingId) return;
        console.debug('[PlayerService] Morceau chargé', track.id);
        this.releaseObjectUrl();
        this.objectUrl = URL.createObjectURL(blob);
        audio.src = this.objectUrl;
        this.loadedTrackId = track.id;
        void audio.play().catch((error: unknown) => {
          console.error('[PlayerService] Lecture impossible', error);
          this.error.set('Impossible de lire ce morceau.');
        });
      },
      error: (error) => {
        if (loadingId !== this.loadingId) return;
        console.error('[PlayerService] Chargement impossible', track.id, error);
        this.playing.set(false);
        this.error.set('Impossible de charger ce morceau.');
      },
    });
  }

  private stopAudio(): void {
    this.loadingId++;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
    }
    this.releaseObjectUrl();
    this.loadedTrackId = null;
    this.playing.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
  }

  private releaseObjectUrl(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  /** Crée l'élément audio et relie ses événements aux signals. */
  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    audio.volume = this.volume();
    audio.muted = this.muted();
    audio.addEventListener('play', () => this.playing.set(true));
    audio.addEventListener('pause', () => this.playing.set(false));
    audio.addEventListener('timeupdate', () => this.currentTime.set(audio.currentTime));
    audio.addEventListener('loadedmetadata', () => {
      this.duration.set(Number.isFinite(audio.duration) ? audio.duration : 0);
    });
    audio.addEventListener('ended', () => this.next());
    this.audio = audio;
    return audio;
  }
}
