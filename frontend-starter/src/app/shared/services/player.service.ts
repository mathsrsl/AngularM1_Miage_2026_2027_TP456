import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Track } from '../models/track.model';
import { AuthService } from './auth.service';
import { TrackService } from './track.service';
import { AudioGraphService } from './audio-graph.service';

/** L5 : aucune répétition, toute la liste, ou le morceau en cours. */
export type RepeatMode = 'off' | 'all' | 'one';
const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];

/** Clé du localStorage : volume et modes (§5.1). Le mode muet n'est pas sauvegardé. */
const STORAGE_KEY = 'gpc_player';

/** Les seules informations d'un événement clavier utiles aux raccourcis (L6). */
export interface ShortcutEvent {
  key: string;
  target: EventTarget | null;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/**
 * L4 : mélange de Fisher-Yates. Renvoie une copie mélangée, sans modifier la liste reçue.
 * `random` peut être remplacé dans les tests pour obtenir un ordre prévisible.
 */
export function fisherYates<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Lecteur audio global (L1–L6).
 * Un seul élément Audio pour toute l'application : il vit dans ce service
 * (providedIn: 'root'), donc la lecture continue quand on change de page.
 */
@Injectable({ providedIn: 'root' })
export class PlayerService {
  private readonly tracks = inject(TrackService);
  private readonly auth = inject(AuthService);
  /** §6 : graphe Web Audio partagé, sur lequel l'élément audio est branché. */
  private readonly graph = inject(AudioGraphService);

  /** Élément audio unique, créé au premier besoin. */
  private audio: HTMLAudioElement | null = null;
  /** URL objet du morceau chargé, révoquée au chargement suivant. */
  private objectUrl: string | null = null;
  /** Évite qu'une réponse HTTP arrivée trop tard remplace un morceau plus récent. */
  private loadingId = 0;
  /** Identifiant du morceau actuellement chargé dans l'élément audio. */
  private loadedTrackId: string | null = null;
  /** Morceaux indisponibles (404) rencontrés à la suite : évite de boucler si aucun n'est lisible. */
  private failedInARow = 0;

  /**
   * L4 : ordre de lecture aléatoire, sous forme de positions dans la file.
   * La file affichée garde l'ordre d'origine ; shufflePos désigne le morceau
   * en cours dans cet ordre. Tout ce qui est après lui n'a pas encore été joué.
   */
  private shuffleOrder: number[] = [];
  private shufflePos = -1;

  readonly queue = signal<Track[]>([]);
  readonly index = signal(-1);
  readonly playing = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly volume = signal(1);
  readonly muted = signal(false);
  readonly shuffle = signal(false);
  readonly repeat = signal<RepeatMode>('off');
  readonly error = signal('');
  /** V1 : fichier du morceau chargé, pour calculer sa forme d'onde sans le retélécharger. */
  readonly currentBlob = signal<Blob | null>(null);

  /** Morceau en cours, ou null si la file est vide. */
  readonly current = computed<Track | null>(() => this.queue()[this.index()] ?? null);

  constructor() {
    this.restoreSettings();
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
    this.insertInQueue(insertAt, track, 'next');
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

  /**
   * PL4 : lit toute une playlist, dans l'ordre ou en aléatoire.
   * La file est remplacée par les morceaux reçus (les morceaux indisponibles
   * ont déjà été retirés par l'appelant : la lecture les saute).
   */
  playList(tracks: Track[], shuffled = false): void {
    if (!tracks.length) return;
    this.clear();
    this.failedInARow = 0;
    this.queue.set([...tracks]);
    if (this.shuffle() !== shuffled) {
      this.shuffle.set(shuffled);
      this.saveSettings();
    }
    // Aucun morceau en cours : en aléatoire, tous les morceaux sont mélangés.
    if (shuffled) this.buildShuffleOrder();
    console.debug('[PlayerService] Lecture d\'une playlist', tracks.length, shuffled ? '(aléatoire)' : '');
    this.next();
  }

  /** Lit le morceau choisi par l'utilisateur (clic dans la file). */
  playAt(position: number): void {
    if (!this.queue()[position]) return;
    this.failedInARow = 0;
    if (this.shuffle()) {
      // Le morceau choisi devient le morceau en cours de l'ordre aléatoire :
      // ceux qui n'ont pas encore été joués restent à jouer.
      const k = this.shuffleOrder.indexOf(position);
      if (k !== -1) {
        this.shuffleOrder.splice(k, 1);
        if (k <= this.shufflePos) this.shufflePos--;
      }
      this.shuffleOrder.splice(this.shufflePos + 1, 0, position);
      this.shufflePos++;
    }
    this.start(position);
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

  /** Morceau suivant (bouton ⏭, touche N, ou fin du morceau précédent). */
  next(): void {
    const target = this.advance();
    if (target === null) {
      // Fin de la file sans répétition : la lecture s'arrête.
      this.audio?.pause();
      return;
    }
    this.start(target);
  }

  /** Après 3 secondes de lecture, revient au début du morceau ; sinon morceau précédent. */
  previous(): void {
    if (this.currentTime() > 3) {
      this.seek(0);
      return;
    }
    if (this.shuffle()) {
      if (this.shufflePos > 0) {
        this.shufflePos--;
        this.start(this.shuffleOrder[this.shufflePos]);
      } else {
        this.seek(0);
      }
      return;
    }
    if (this.index() > 0) this.start(this.index() - 1);
    else this.seek(0);
  }

  seek(seconds: number): void {
    if (!this.audio) return;
    this.audio.currentTime = Math.max(0, seconds);
    this.currentTime.set(this.audio.currentTime);
  }

  /** Volume entre 0 et 1, sauvegardé dans le localStorage. */
  setVolume(value: number): void {
    const volume = Math.min(1, Math.max(0, value));
    this.volume.set(volume);
    if (this.audio) this.audio.volume = volume;
    this.saveSettings();
  }

  toggleMute(): void {
    this.muted.update((muted) => !muted);
    if (this.audio) this.audio.muted = this.muted();
  }

  /**
   * L4 : active ou désactive la lecture aléatoire.
   * Désactiver rétablit l'ordre d'origine à partir du morceau en cours,
   * car `index` désigne toujours sa position dans la file d'origine.
   */
  toggleShuffle(): void {
    this.shuffle.update((shuffle) => !shuffle);
    if (this.shuffle()) {
      this.buildShuffleOrder();
    } else {
      this.shuffleOrder = [];
      this.shufflePos = -1;
    }
    console.debug('[PlayerService] Lecture aléatoire', this.shuffle());
    this.saveSettings();
  }

  /** L5 : un seul bouton, aucune → toute la liste → morceau en cours → aucune. */
  cycleRepeat(): void {
    const next = REPEAT_MODES[(REPEAT_MODES.indexOf(this.repeat()) + 1) % REPEAT_MODES.length];
    this.repeat.set(next);
    console.debug('[PlayerService] Répétition', next);
    this.saveSettings();
  }

  /**
   * L6 : Espace (lecture/pause), ← et → (±5 s), N et P (suivant, précédent).
   * Renvoie true si la touche a été traitée (le composant appelle alors preventDefault).
   */
  handleShortcut(event: ShortcutEvent): boolean {
    if (event.ctrlKey || event.altKey || event.metaKey) return false;
    // Sans morceau, Espace doit continuer à faire défiler la page.
    if (!this.current()) return false;

    // On ne détourne pas la saisie ni les touches d'un bouton ou d'un lien qui a le focus.
    const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
    const tag = target?.tagName?.toUpperCase() ?? '';
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(tag) || target?.isContentEditable) {
      return false;
    }

    switch (event.key) {
      case ' ':
        this.togglePlay();
        return true;
      case 'ArrowLeft':
        this.seek(this.currentTime() - 5);
        return true;
      case 'ArrowRight':
        this.seek(Math.min(this.duration() || Infinity, this.currentTime() + 5));
        return true;
      case 'n':
      case 'N':
        this.next();
        return true;
      case 'p':
      case 'P':
        this.previous();
        return true;
      default:
        return false;
    }
  }

  /** L3 : ajoute la piste juste après le morceau en cours (« à la suite »). */
  playNext(track: Track): void {
    this.insertInQueue(this.index() + 1, track, 'next');
    console.debug('[PlayerService] Ajout à la suite', track.id);
  }

  /** L3 : ajoute la piste en fin de file. */
  addToQueue(track: Track): void {
    this.insertInQueue(this.queue().length, track, 'end');
    console.debug('[PlayerService] Ajout en fin de file', track.id);
  }

  /** L3 : retire le morceau à cette position, en gardant le bon morceau en cours. */
  removeAt(position: number): void {
    const queue = this.queue();
    if (position < 0 || position >= queue.length) return;
    const wasCurrent = position === this.index();
    const wasPlaying = this.playing();

    this.queue.set([...queue.slice(0, position), ...queue.slice(position + 1)]);

    if (this.shuffle()) {
      const k = this.shuffleOrder.indexOf(position);
      if (k !== -1) {
        this.shuffleOrder.splice(k, 1);
        if (k <= this.shufflePos) this.shufflePos--;
      }
      // Les positions situées après le morceau retiré reculent d'une case.
      this.shuffleOrder = this.shuffleOrder.map((item) => (item > position ? item - 1 : item));
    }

    if (position < this.index()) {
      this.index.update((index) => index - 1);
    } else if (wasCurrent) {
      // Le morceau suivant (dans l'ordre de lecture) prend la place du morceau retiré.
      let nextIndex: number | undefined;
      if (this.shuffle()) {
        nextIndex = this.shuffleOrder[this.shufflePos + 1];
        if (nextIndex !== undefined) this.shufflePos++;
      } else if (position < this.queue().length) {
        nextIndex = position;
      }

      if (nextIndex === undefined) {
        this.stopAudio();
        this.index.set(-1);
      } else if (wasPlaying) {
        this.start(nextIndex);
      } else {
        this.stopAudio();
        this.index.set(nextIndex);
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

    // Même déplacement appliqué aux positions, pour savoir où chaque morceau est arrivé.
    const positions = queue.map((_, position) => position);
    const [movedPosition] = positions.splice(from, 1);
    positions.splice(to, 0, movedPosition);
    const newPositionOf = (oldPosition: number) => positions.indexOf(oldPosition);

    if (this.index() !== -1) this.index.set(newPositionOf(this.index()));
    this.shuffleOrder = this.shuffleOrder.map(newPositionOf);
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
    this.shuffleOrder = [];
    this.shufflePos = -1;
  }

  /** Lance le morceau à cette position, sans toucher à l'ordre aléatoire. */
  private start(position: number): void {
    const track = this.queue()[position];
    if (!track) return;
    this.index.set(position);
    this.load(track);
  }

  /**
   * Calcule la position du morceau suivant, ou null en fin de file sans répétition.
   * En mode aléatoire, chaque morceau est joué une fois avant un nouveau mélange.
   */
  private advance(): number | null {
    const length = this.queue().length;
    if (!length) return null;

    if (this.shuffle()) {
      if (this.shufflePos + 1 < this.shuffleOrder.length) {
        this.shufflePos++;
        return this.shuffleOrder[this.shufflePos];
      }
      if (this.repeat() !== 'all') return null;
      // Tout a été joué : nouveau tour avec un nouveau mélange.
      this.shuffleOrder = this.newShuffleRound();
      this.shufflePos = 0;
      return this.shuffleOrder[0];
    }

    if (this.index() + 1 < length) return this.index() + 1;
    return this.repeat() === 'all' ? 0 : null;
  }

  /** Ordre aléatoire de départ : le morceau en cours d'abord, puis les autres mélangés. */
  private buildShuffleOrder(): void {
    const positions = this.queue().map((_, position) => position);
    const current = this.index();
    if (current === -1) {
      this.shuffleOrder = fisherYates(positions);
      this.shufflePos = -1;
    } else {
      this.shuffleOrder = [current, ...fisherYates(positions.filter((position) => position !== current))];
      this.shufflePos = 0;
    }
  }

  /** Nouveau mélange complet, qui ne commence pas par le morceau qui vient d'être joué. */
  private newShuffleRound(): number[] {
    const order = fisherYates(this.queue().map((_, position) => position));
    if (order.length > 1 && order[0] === this.index()) {
      [order[0], order[1]] = [order[1], order[0]];
    }
    return order;
  }

  /** Insère une piste dans la file et met à jour l'index et l'ordre aléatoire. */
  private insertInQueue(position: number, track: Track, shuffleSlot: 'next' | 'end'): void {
    this.queue.update((queue) => [...queue.slice(0, position), track, ...queue.slice(position)]);
    if (this.index() >= position) this.index.update((index) => index + 1);
    if (!this.shuffle()) return;

    this.shuffleOrder = this.shuffleOrder.map((item) => (item >= position ? item + 1 : item));
    if (shuffleSlot === 'next') {
      // « À la suite » : joué juste après le morceau en cours, même en aléatoire.
      this.shuffleOrder.splice(this.shufflePos + 1, 0, position);
    } else {
      this.shuffleOrder.push(position);
    }
  }

  /** Relit le volume et les modes sauvegardés ; une valeur invalide est ignorée. */
  private restoreSettings(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) {
        this.volume.set(saved.volume);
      }
      if (typeof saved.shuffle === 'boolean') this.shuffle.set(saved.shuffle);
      if (REPEAT_MODES.includes(saved.repeat)) this.repeat.set(saved.repeat);
    } catch (error) {
      console.warn('[PlayerService] Réglages locaux illisibles : valeurs par défaut', error);
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ volume: this.volume(), shuffle: this.shuffle(), repeat: this.repeat() }),
      );
    } catch (error) {
      console.warn('[PlayerService] Réglages non sauvegardés', error);
    }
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
        this.failedInARow = 0;
        this.releaseObjectUrl();
        this.objectUrl = URL.createObjectURL(blob);
        audio.src = this.objectUrl;
        this.loadedTrackId = track.id;
        this.currentBlob.set(blob);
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

        // §5.2 : un morceau devenu indisponible (supprimé, partage arrêté) est sauté,
        // sauf si tous les morceaux de la file ont échoué l'un après l'autre.
        if (error?.status === 404) {
          this.failedInARow++;
          if (this.failedInARow < this.queue().length) {
            console.warn('[PlayerService] Morceau indisponible, passage au suivant', track.id);
            this.error.set('Morceau indisponible : passage au suivant.');
            this.next();
          }
        }
      },
    });
  }

  /** L5 : fin d'un morceau. En mode « morceau en cours », il reprend du début. */
  private onEnded(): void {
    if (this.repeat() === 'one' && this.audio) {
      this.audio.currentTime = 0;
      void this.audio.play().catch((error: unknown) => {
        console.error('[PlayerService] Répétition impossible', error);
        this.error.set('Impossible de relancer ce morceau.');
      });
      return;
    }
    this.next();
  }

  private stopAudio(): void {
    this.loadingId++;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
    }
    this.releaseObjectUrl();
    this.loadedTrackId = null;
    this.currentBlob.set(null);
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
    audio.addEventListener('ended', () => this.onEnded());
    this.audio = audio;
    // §6 : le même élément alimente le graphe audio (visualisations, puis égaliseur).
    this.graph.attach(audio);
    return audio;
  }
}
