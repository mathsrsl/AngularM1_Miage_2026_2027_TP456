import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { PlayerService } from './player.service';
import { AuthService } from './auth.service';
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

  beforeEach(() => {
    vi.stubGlobal('Audio', FakeAudio);
    FakeAudio.last = null;
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DOCUMENT, useValue: fakeDocument },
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
});
