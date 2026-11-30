import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { fisherYates, PlayerService, ShortcutEvent } from './player.service';
import { AuthService } from './auth.service';
import { AudioGraphService } from './audio-graph.service';
import { Track } from '../models/track.model';

/**
 * Doublure de l'élément Audio : l'environnement de test Node n'a pas de
 * vrai navigateur. Elle garde l'état utile et déclenche les événements.
 */
class FakeAudio {
  static last: FakeAudio | null = null;
  paused = true;
  currentTime = 0;
  duration = 0;
  volume = 1;
  muted = false;
  src = '';
  private listeners = new Map<string, Array<() => void>>();

  constructor() {
    FakeAudio.last = this;
  }

  addEventListener(name: string, listener: () => void): void {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }

  emit(name: string): void {
    for (const listener of this.listeners.get(name) ?? []) listener();
  }

  play(): Promise<void> {
    this.paused = false;
    this.emit('play');
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
    this.emit('pause');
  }

  removeAttribute(): void {
    this.src = '';
  }
}

/**
 * Document minimal : TestBed.tick() (qui exécute les effects) lit
 * document.body, absent du faux document de test-setup.ts.
 */
const fakeElement: any = {
  querySelector: () => null,
  querySelectorAll: () => [],
  appendChild: () => fakeElement,
  removeChild: () => fakeElement,
  setAttribute: () => {},
  getAttribute: () => null,
  style: {},
};
const fakeDocument: any = {
  body: fakeElement,
  head: fakeElement,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => fakeElement,
  createComment: () => fakeElement,
  createTextNode: () => fakeElement,
};

function track(id: string): Track {
  return { id, title: `Piste ${id}` } as Track;
}

describe('PlayerService', () => {
  let player: PlayerService;
  let auth: AuthService;
  let httpTesting: HttpTestingController;

  /** Répond à la requête audio de cette piste avec un petit blob. */
  function flushAudio(id: string): void {
    httpTesting.expectOne(`/api/tracks/${id}/audio`).flush(new Blob(['son']));
  }

  const fakeGraph = { attach: vi.fn() };

  beforeEach(() => {
    fakeGraph.attach.mockClear();
    vi.stubGlobal('Audio', FakeAudio);
    FakeAudio.last = null;
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DOCUMENT, useValue: fakeDocument },
        // Le vrai graphe a besoin de Web Audio : on vérifie seulement le branchement.
        { provide: AudioGraphService, useValue: fakeGraph },
      ],
    });
    auth = TestBed.inject(AuthService);
    auth.token.set('fake-token');
    player = TestBed.inject(PlayerService);
    httpTesting = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('play() charge /api/tracks/:id/audio et lance la lecture', () => {
    player.play(track('a'));
    flushAudio('a');

    expect(player.current()?.id).toBe('a');
    expect(player.playing()).toBe(true);
    expect(player.isPlaying('a')).toBe(true);
    expect(FakeAudio.last?.src).not.toBe('');
  });

  it('toggle() met en pause puis reprend le morceau en cours', () => {
    player.play(track('a'));
    flushAudio('a');

    player.toggle(track('a'));
    expect(player.playing()).toBe(false);

    player.toggle(track('a'));
    expect(player.playing()).toBe(true);
  });

  it('playNext() ajoute à la suite et addToQueue() en fin de file', () => {
    player.play(track('a'));
    flushAudio('a');
    player.addToQueue(track('c'));
    player.playNext(track('b'));

    expect(player.queue().map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(player.current()?.id).toBe('a');
  });

  it('next() et la fin d\'un morceau passent au suivant ; la file s\'arrête à la fin', () => {
    player.play(track('a'));
    flushAudio('a');
    player.addToQueue(track('b'));

    FakeAudio.last?.emit('ended');
    flushAudio('b');
    expect(player.current()?.id).toBe('b');

    player.next();
    expect(player.current()?.id).toBe('b');
    expect(player.playing()).toBe(false);
  });

  it('previous() revient au début après 3 s, sinon au morceau précédent', () => {
    player.addToQueue(track('a'));
    player.addToQueue(track('b'));
    player.playAt(1);
    flushAudio('b');

    player.seek(10);
    player.previous();
    expect(player.currentTime()).toBe(0);
    expect(player.current()?.id).toBe('b');

    player.previous();
    flushAudio('a');
    expect(player.current()?.id).toBe('a');
  });

  it('removeAt() garde le bon morceau en cours', () => {
    ['a', 'b', 'c'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(2);
    flushAudio('c');

    player.removeAt(0);

    expect(player.queue().map((item) => item.id)).toEqual(['b', 'c']);
    expect(player.current()?.id).toBe('c');
  });

  it('removeAt() du morceau en cours lance le suivant', () => {
    ['a', 'b'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');

    player.removeAt(0);
    flushAudio('b');

    expect(player.current()?.id).toBe('b');
  });

  it('move() réordonne la file en gardant le bon morceau en cours', () => {
    ['a', 'b', 'c'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(1);
    flushAudio('b');

    player.move(0, 2);
    expect(player.queue().map((item) => item.id)).toEqual(['b', 'c', 'a']);
    expect(player.current()?.id).toBe('b');

    player.move(0, 1);
    expect(player.queue().map((item) => item.id)).toEqual(['c', 'b', 'a']);
    expect(player.current()?.id).toBe('b');
  });

  it('forget() retire toutes les occurrences d\'une piste supprimée', () => {
    ['a', 'b', 'a'].forEach((id) => player.addToQueue(track(id)));

    player.forget('a');

    expect(player.queue().map((item) => item.id)).toEqual(['b']);
  });

  it('setVolume() borne le volume entre 0 et 1, toggleMute() coupe le son', () => {
    player.play(track('a'));
    flushAudio('a');

    player.setVolume(2);
    expect(player.volume()).toBe(1);
    player.setVolume(0.4);
    expect(FakeAudio.last?.volume).toBe(0.4);

    player.toggleMute();
    expect(player.muted()).toBe(true);
    expect(FakeAudio.last?.muted).toBe(true);
  });

  it('la déconnexion arrête la lecture et vide la file', () => {
    player.play(track('a'));
    flushAudio('a');

    auth.token.set(null);
    TestBed.tick();

    expect(player.queue()).toEqual([]);
    expect(player.current()).toBeNull();
    expect(player.playing()).toBe(false);
  });

  // ----- Phase 3 : L4 (aléatoire), L5 (répétition), L6 (raccourcis), sauvegarde locale -----

  /** Répond à la requête audio en attente et renvoie l'id du morceau en cours. */
  function flushCurrent(): string {
    httpTesting.expectOne((request) => request.url.endsWith('/audio')).flush(new Blob(['son']));
    return player.current()?.id ?? '';
  }

  /** Événement clavier minimal pour handleShortcut(). */
  function key(name: string, extra: Partial<ShortcutEvent> = {}): ShortcutEvent {
    return { key: name, target: null, ctrlKey: false, altKey: false, metaKey: false, ...extra };
  }

  it('fisherYates() renvoie une permutation, prévisible avec un random fixe, sans modifier la liste', () => {
    const items = [1, 2, 3, 4];

    expect(fisherYates(items, () => 0)).toEqual([2, 3, 4, 1]);
    expect([...fisherYates(items)].sort()).toEqual([1, 2, 3, 4]);
    expect(items).toEqual([1, 2, 3, 4]);
  });

  it('aléatoire : le morceau en cours reste le premier et chaque morceau est joué une fois', () => {
    ['a', 'b', 'c', 'd', 'e'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.toggleShuffle();

    const played = ['a'];
    for (let i = 0; i < 4; i++) {
      player.next();
      played.push(flushCurrent());
    }
    expect([...played].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);

    // Tout a été joué et la répétition est désactivée : la lecture s'arrête.
    player.next();
    expect(player.playing()).toBe(false);
  });

  it('désactiver l\'aléatoire reprend l\'ordre d\'origine à partir du morceau en cours', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    ['a', 'b', 'c', 'd', 'e'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.toggleShuffle(); // ordre aléatoire : a, c, d, e, b

    player.next();
    expect(flushCurrent()).toBe('c');

    player.toggleShuffle();
    player.next();
    expect(flushCurrent()).toBe('d');
    expect(player.queue().map((item) => item.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    random.mockRestore();
  });

  it('aléatoire : « à la suite » est joué juste après le morceau en cours', () => {
    ['a', 'b', 'c', 'd'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.toggleShuffle();

    player.playNext(track('z'));
    player.next();

    expect(flushCurrent()).toBe('z');
  });

  it('aléatoire : retirer un morceau garde un ordre de lecture cohérent', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    ['a', 'b', 'c', 'd'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.toggleShuffle(); // ordre aléatoire : a, c, d, b

    player.removeAt(2); // retire c
    player.next();
    expect(flushCurrent()).toBe('d');
    player.next();
    expect(flushCurrent()).toBe('b');
    player.next();
    expect(player.playing()).toBe(false);
    random.mockRestore();
  });

  it('cycleRepeat() passe de aucune à toute la liste, puis au morceau en cours, puis à aucune', () => {
    expect(player.repeat()).toBe('off');
    player.cycleRepeat();
    expect(player.repeat()).toBe('all');
    player.cycleRepeat();
    expect(player.repeat()).toBe('one');
    player.cycleRepeat();
    expect(player.repeat()).toBe('off');
  });

  it('répétition du morceau : la fin du morceau le relance du début', () => {
    ['a', 'b'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.cycleRepeat();
    player.cycleRepeat(); // 'one'

    FakeAudio.last!.currentTime = 50;
    FakeAudio.last!.emit('ended');

    expect(player.current()?.id).toBe('a');
    expect(FakeAudio.last!.currentTime).toBe(0);
    expect(player.playing()).toBe(true);
  });

  it('répétition de toute la liste : après le dernier morceau, retour au premier', () => {
    ['a', 'b'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(1);
    flushAudio('b');
    player.cycleRepeat(); // 'all'

    FakeAudio.last!.emit('ended');

    expect(flushCurrent()).toBe('a');
  });

  it('aléatoire + toute la liste : chaque tour joue tous les morceaux une fois', () => {
    ['a', 'b', 'c'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    player.toggleShuffle();
    player.cycleRepeat(); // 'all'

    const firstRound = ['a'];
    for (let i = 0; i < 2; i++) {
      player.next();
      firstRound.push(flushCurrent());
    }
    const secondRound: string[] = [];
    for (let i = 0; i < 3; i++) {
      player.next();
      secondRound.push(flushCurrent());
    }

    expect([...firstRound].sort()).toEqual(['a', 'b', 'c']);
    expect([...secondRound].sort()).toEqual(['a', 'b', 'c']);
    expect(secondRound[0]).not.toBe(firstRound[2]);
  });

  it('raccourcis : Espace, flèches ±5 s, N et P', () => {
    ['a', 'b'].forEach((id) => player.addToQueue(track(id)));
    player.playAt(0);
    flushAudio('a');
    FakeAudio.last!.duration = 100;
    FakeAudio.last!.emit('loadedmetadata');

    expect(player.handleShortcut(key(' '))).toBe(true);
    expect(player.playing()).toBe(false);
    player.handleShortcut(key(' '));
    expect(player.playing()).toBe(true);

    player.seek(20);
    player.handleShortcut(key('ArrowRight'));
    expect(player.currentTime()).toBe(25);
    player.handleShortcut(key('ArrowLeft'));
    expect(player.currentTime()).toBe(20);

    expect(player.handleShortcut(key('N'))).toBe(true);
    expect(flushCurrent()).toBe('b');

    player.seek(0);
    expect(player.handleShortcut(key('p'))).toBe(true);
    expect(flushCurrent()).toBe('a');
  });

  it('raccourcis ignorés pendant la saisie, avec Ctrl, ou sans morceau', () => {
    expect(player.handleShortcut(key(' '))).toBe(false);

    player.play(track('a'));
    flushAudio('a');

    expect(player.handleShortcut(key(' ', { target: { tagName: 'input' } as unknown as EventTarget }))).toBe(false);
    expect(player.handleShortcut(key('n', { ctrlKey: true }))).toBe(false);
    expect(player.handleShortcut(key('x'))).toBe(false);
    expect(player.playing()).toBe(true);
  });

  it('le volume et les modes sont sauvegardés puis relus, sans le mode muet', () => {
    player.setVolume(0.3);
    player.toggleShuffle();
    player.cycleRepeat();
    player.toggleMute();

    expect(JSON.parse(localStorage.getItem('gpc_player') ?? '{}')).toEqual({
      volume: 0.3,
      shuffle: true,
      repeat: 'all',
    });

    const restored = TestBed.runInInjectionContext(() => new PlayerService());
    expect(restored.volume()).toBe(0.3);
    expect(restored.shuffle()).toBe(true);
    expect(restored.repeat()).toBe('all');
    expect(restored.muted()).toBe(false);
  });

  it('des réglages sauvegardés invalides sont ignorés', () => {
    localStorage.setItem('gpc_player', '{"volume":5,"shuffle":"oui","repeat":"toujours"}');
    const fromInvalid = TestBed.runInInjectionContext(() => new PlayerService());
    expect(fromInvalid.volume()).toBe(1);
    expect(fromInvalid.shuffle()).toBe(false);
    expect(fromInvalid.repeat()).toBe('off');

    localStorage.setItem('gpc_player', 'pas du json');
    const fromBroken = TestBed.runInInjectionContext(() => new PlayerService());
    expect(fromBroken.volume()).toBe(1);
  });

  // ----- Phase 5 : PL4 (lecture d'une playlist, morceaux indisponibles sautés) -----

  it('playList() remplace la file et lit la playlist dans l\'ordre', () => {
    player.addToQueue(track('x'));
    player.playList([track('a'), track('b'), track('c')]);

    expect(flushCurrent()).toBe('a');
    expect(player.queue().map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(player.shuffle()).toBe(false);
  });

  it('playList(…, true) active l\'aléatoire et joue chaque morceau une fois', () => {
    player.playList([track('a'), track('b'), track('c')], true);

    const played = [flushCurrent()];
    player.next();
    played.push(flushCurrent());
    player.next();
    played.push(flushCurrent());

    expect(player.shuffle()).toBe(true);
    expect([...played].sort()).toEqual(['a', 'b', 'c']);
  });

  it('un morceau devenu indisponible (404) est sauté', () => {
    player.playList([track('a'), track('b')]);

    httpTesting.expectOne('/api/tracks/a/audio')
      .flush(new Blob(['Piste inconnue']), { status: 404, statusText: 'Not Found' });

    expect(flushCurrent()).toBe('b');
    expect(player.playing()).toBe(true);
  });

  it('si tous les morceaux sont indisponibles, la lecture s\'arrête sans boucler', () => {
    player.cycleRepeat(); // 'all' : sans garde-fou, la file bouclerait
    player.playList([track('a'), track('b')]);
    const notFound = { status: 404, statusText: 'Not Found' };

    httpTesting.expectOne('/api/tracks/a/audio').flush(new Blob([]), notFound);
    httpTesting.expectOne('/api/tracks/b/audio').flush(new Blob([]), notFound);

    // afterEach vérifie qu'aucune autre requête audio n'a été envoyée.
    expect(player.playing()).toBe(false);
    expect(player.error()).toBe('Impossible de charger ce morceau.');
  });

  // ----- Phase 6 : branchement sur le graphe Web Audio (§6) -----

  it('l\'unique élément audio est branché une seule fois sur le graphe, et le morceau est exposé', () => {
    player.addToQueue(track('a'));
    player.addToQueue(track('b'));
    player.playAt(0);
    flushAudio('a');
    player.next();
    flushAudio('b');

    expect(fakeGraph.attach).toHaveBeenCalledTimes(1);
    expect(fakeGraph.attach).toHaveBeenCalledWith(FakeAudio.last);
    expect(player.currentBlob()).toBeInstanceOf(Blob);

    player.clear();
    expect(player.currentBlob()).toBeNull();
  });
});
