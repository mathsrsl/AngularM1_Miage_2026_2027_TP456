import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/core';
import { AudioGraphService, FFT_SIZE } from './audio-graph.service';
import { EQ_BANDS, EQ_Q } from './equalizer-presets';

/** Paramètre audio simulé (gain, fréquence, pan…) qui retient les changements progressifs. */
class FakeParam {
  targets: Array<{ value: number; time: number; constant: number }> = [];
  constructor(public value = 0) {}
  setTargetAtTime(value: number, time: number, constant: number): void {
    this.targets.push({ value, time, constant });
  }
}

/** Nœud audio simulé : il retient les nœuds auxquels il est relié. */
class FakeNode {
  connections: FakeNode[] = [];
  constructor(readonly kind: string) {}
  connect(target: FakeNode): FakeNode {
    this.connections.push(target);
    return target;
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1);
  constructor() {
    super('gain');
  }
}

class FakePanner extends FakeNode {
  pan = new FakeParam(0);
  constructor() {
    super('panner');
  }
}

class FakeBiquad extends FakeNode {
  type = '';
  frequency = new FakeParam();
  Q = new FakeParam();
  gain = new FakeParam();
  constructor() {
    super('biquad');
  }
  /** Réponse simulée : amplitude linéaire correspondant au gain de la bande. */
  getFrequencyResponse(_frequencies: Float32Array, magnitude: Float32Array): void {
    magnitude.fill(10 ** (this.gain.value / 20));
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
  currentTime = 5;
  destination = new FakeNode('destination');
  analyser = new FakeAnalyser();
  gains: FakeGain[] = [];
  biquads: FakeBiquad[] = [];
  panners: FakePanner[] = [];
  sources: FakeNode[] = [];
  resume = vi.fn(() => Promise.resolve());
  decodeAudioData = vi.fn(() => Promise.resolve({ duration: 3 }));

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createAnalyser(): FakeAnalyser {
    return this.analyser;
  }
  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBiquadFilter(): FakeBiquad {
    const biquad = new FakeBiquad();
    this.biquads.push(biquad);
    return biquad;
  }
  createStereoPanner(): FakePanner {
    const panner = new FakePanner();
    this.panners.push(panner);
    return panner;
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

  /** Les 10 filtres reliés (les 10 suivants sont les filtres d'aperçu de la courbe). */
  function connectedFilters(context: FakeAudioContext): FakeBiquad[] {
    return context.biquads.slice(0, EQ_BANDS.length);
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
    expect(graph.contextReady()).toBe(false);
  });

  it('un seul AudioContext pour toute l\'application, même après plusieurs gestes', () => {
    gesture('pointerdown');
    gesture('keydown');
    gesture('pointerdown');

    expect(FakeAudioContext.instances.length).toBe(1);
    expect(graph.contextReady()).toBe(true);
  });

  it('le graphe relie source → preamp → 10 filtres → balance → analyseur → destination', () => {
    gesture();
    graph.attach({} as HTMLMediaElement);
    const context = FakeAudioContext.instances[0];
    const [eqInput, eqOutput, preamp] = context.gains;
    const filters = connectedFilters(context);
    const panner = context.panners[0];

    expect(context.analyser.fftSize).toBe(FFT_SIZE);
    expect(context.sources[0].connections).toEqual([eqInput]);
    expect(eqInput.connections).toEqual([preamp]);
    expect(preamp.connections).toEqual([filters[0]]);
    for (let i = 0; i < filters.length - 1; i++) {
      expect(filters[i].connections).toEqual([filters[i + 1]]);
    }
    expect(filters[filters.length - 1].connections).toEqual([panner]);
    expect(panner.connections).toEqual([eqOutput]);
    expect(eqOutput.connections).toEqual([context.analyser]);
    expect(context.analyser.connections).toEqual([context.destination]);
    expect(graph.ready()).toBe(true);
  });

  it('E1 : un filtre par bande, lowshelf à 32 Hz, highshelf à 16 kHz, peaking ailleurs, Q 1,4', () => {
    gesture();
    const filters = connectedFilters(FakeAudioContext.instances[0]);

    expect(filters.map((filter) => filter.frequency.value)).toEqual([...EQ_BANDS]);
    expect(filters[0].type).toBe('lowshelf');
    expect(filters[9].type).toBe('highshelf');
    expect(filters.slice(1, 9).every((filter) => filter.type === 'peaking')).toBe(true);
    expect(filters.every((filter) => filter.Q.value === EQ_Q)).toBe(true);
  });

  it('un changement de réglage est progressif (setTargetAtTime)', () => {
    gesture();
    const context = FakeAudioContext.instances[0];
    const gains = [6, 0, 0, 0, 0, 0, 0, 0, 0, -3];

    graph.applyEqualizer({ gains, preampDb: -6, balance: 0.5 });

    const filters = connectedFilters(context);
    expect(filters[0].gain.targets).toEqual([{ value: 6, time: 5, constant: 0.02 }]);
    expect(filters[9].gain.targets[0].value).toBe(-3);
    expect(context.gains[2].gain.targets[0].value).toBeCloseTo(10 ** (-6 / 20));
    expect(context.panners[0].pan.targets[0].value).toBe(0.5);
  });

  it('les réglages reçus avant le premier geste sont appliqués à la création du contexte', () => {
    graph.applyEqualizer({ gains: [4, 0, 0, 0, 0, 0, 0, 0, 0, 0], preampDb: 0, balance: -1 });
    gesture();
    const context = FakeAudioContext.instances[0];

    expect(connectedFilters(context)[0].gain.value).toBe(4);
    expect(context.panners[0].pan.value).toBe(-1);
  });

  it('E5 : la courbe additionne les 10 filtres et la preamp, en dB', () => {
    expect(graph.frequencyResponse(new Float32Array(3))).toBeNull();

    gesture();
    graph.applyEqualizer({ gains: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], preampDb: -2, balance: 0 });
    const response = graph.frequencyResponse(new Float32Array([100, 1000, 10000]));

    // 10 filtres à +1 dB et une preamp à −2 dB : +8 dB à chaque fréquence.
    expect(Array.from(response!).every((db) => Math.abs(db - 8) < 1e-4)).toBe(true);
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
