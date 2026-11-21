import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/core';
import { AudioGraphService, FFT_SIZE } from './audio-graph.service';

/** Nœud audio simulé : il retient les nœuds auxquels il est relié. */
class FakeNode {
  connections: FakeNode[] = [];
  constructor(readonly kind: string) {}
  connect(target: FakeNode): FakeNode {
    this.connections.push(target);
    return target;
  }
}

class FakeAnalyser extends FakeNode {
  fftSize = 0;
  constructor() {
    super('analyser');
  }
  getByteFrequencyData(array: Uint8Array): void {
    array.fill(200);
  }
  getByteTimeDomainData(array: Uint8Array): void {
    array.fill(128);
  }
}

/** Doublure d'AudioContext : l'environnement de test n'a pas de Web Audio. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: 'running' | 'suspended' = 'running';
  destination = new FakeNode('destination');
  analyser = new FakeAnalyser();
  gains: FakeNode[] = [];
  sources: FakeNode[] = [];
  resume = vi.fn(() => Promise.resolve());
  decodeAudioData = vi.fn(() => Promise.resolve({ duration: 3 }));

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createAnalyser(): FakeAnalyser {
    return this.analyser;
  }
  createGain(): FakeNode {
    const gain = new FakeNode('gain');
    this.gains.push(gain);
    return gain;
  }
  createMediaElementSource(): FakeNode {
    const source = new FakeNode('source');
    this.sources.push(source);
    return source;
  }
}

describe('AudioGraphService', () => {
  let graph: AudioGraphService;
  /** Écouteurs posés sur le faux document, pour simuler un geste de l'utilisateur. */
  let listeners: Record<string, () => void>;

  function gesture(type = 'pointerdown'): void {
    listeners[type]();
  }

  beforeEach(() => {
    FakeAudioContext.instances = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
    listeners = {};
    const fakeDocument = {
      addEventListener: (type: string, listener: () => void) => (listeners[type] = listener),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: fakeDocument }],
    });
    graph = TestBed.inject(AudioGraphService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('aucun AudioContext n\'est créé avant le premier geste', () => {
    graph.attach({} as HTMLMediaElement);

    expect(FakeAudioContext.instances.length).toBe(0);
    expect(graph.ready()).toBe(false);
  });

  it('un seul AudioContext pour toute l\'application, même après plusieurs gestes', () => {
    gesture('pointerdown');
    gesture('keydown');
    gesture('pointerdown');

    expect(FakeAudioContext.instances.length).toBe(1);
  });

  it('le graphe relie source → entrée de l\'égaliseur → sortie → analyseur → destination', () => {
    gesture();
    graph.attach({} as HTMLMediaElement);
    const context = FakeAudioContext.instances[0];
    const [eqInput, eqOutput] = context.gains;

    expect(context.analyser.fftSize).toBe(FFT_SIZE);
    expect(context.sources[0].connections).toEqual([eqInput]);
    expect(eqInput.connections).toEqual([eqOutput]);
    expect(eqOutput.connections).toEqual([context.analyser]);
    expect(context.analyser.connections).toEqual([context.destination]);
    expect(graph.ready()).toBe(true);
  });

  it('l\'élément attaché avant le premier geste est branché à ce geste, une seule fois', () => {
    graph.attach({} as HTMLMediaElement);
    gesture();
    gesture();

    expect(FakeAudioContext.instances[0].sources.length).toBe(1);
    expect(graph.ready()).toBe(true);
  });

  it('un contexte suspendu est relancé au geste suivant', () => {
    gesture();
    const context = FakeAudioContext.instances[0];
    context.state = 'suspended';

    gesture();

    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  it('les données de l\'analyseur sont recopiées dans les tableaux fournis', () => {
    gesture();
    const frequencies = new Uint8Array(graph.frequencyBinCount);
    const samples = new Uint8Array(FFT_SIZE);

    graph.fillFrequencyData(frequencies);
    graph.fillTimeDomainData(samples);

    expect(frequencies.length).toBe(1024);
    expect(frequencies[0]).toBe(200);
    expect(samples[0]).toBe(128);
  });

  it('decode() utilise le même contexte, et renvoie null avant le premier geste', async () => {
    const blob = new Blob(['son']);
    expect(await graph.decode(blob)).toBeNull();

    gesture();
    const buffer = await graph.decode(blob);

    expect(FakeAudioContext.instances[0].decodeAudioData).toHaveBeenCalledTimes(1);
    expect(buffer).toEqual({ duration: 3 });
  });
});
