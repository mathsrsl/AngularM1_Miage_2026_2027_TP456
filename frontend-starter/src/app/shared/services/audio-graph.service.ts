import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { dbToGain, EQ_BANDS, EQ_Q, filterTypeFor } from './equalizer-presets';

/** §6 : taille de la FFT de l'analyseur (1024 valeurs de fréquence). */
export const FFT_SIZE = 2048;

/** §7 : constante de temps de setTargetAtTime (changement progressif, sans craquement). */
const SMOOTHING_SECONDS = 0.02;

/** Valeurs effectivement appliquées à l'égaliseur (après le bypass éventuel). */
export interface EqualizerValues {
  gains: number[];
  preampDb: number;
  balance: number;
}

/**
 * Graphe Web Audio partagé (§6, §7).
 * Un seul AudioContext pour toute l'application, créé au premier geste de
 * l'utilisateur (règle d'autoplay des navigateurs). Graphe :
 *
 *   MediaElementSource → eqInput → preamp → 10 filtres → balance → eqOutput → Analyser → destination
 */
@Injectable({ providedIn: 'root' })
export class AudioGraphService {
  private readonly document = inject(DOCUMENT);

  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  /** Points d'insertion de l'égaliseur. */
  private eqInput: GainNode | null = null;
  private eqOutput: GainNode | null = null;
  /** E1, E3 : nœuds de l'égaliseur. */
  private preamp: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private panner: StereoPannerNode | null = null;
  /**
   * E5 : copies non reliées des filtres, réglées tout de suite sur les valeurs
   * visées. La courbe de réponse n'attend pas la fin de setTargetAtTime.
   */
  private previewFilters: BiquadFilterNode[] = [];
  /** Dernières valeurs reçues, appliquées aussi à la création du contexte. */
  private values: EqualizerValues = { gains: EQ_BANDS.map(() => 0), preampDb: 0, balance: 0 };

  /** Élément audio du PlayerService, et sa source (créée une seule fois). */
  private element: HTMLMediaElement | null = null;
  private source: MediaElementAudioSourceNode | null = null;

  /** Vrai dès que l'AudioContext existe (la courbe de l'égaliseur peut être calculée). */
  readonly contextReady = signal(false);
  /** Vrai quand le contexte existe et que l'élément audio y est branché. */
  readonly ready = signal(false);

  constructor() {
    // Phase de capture : le contexte est créé avant que le clic « Lire » soit traité.
    const unlock = () => this.unlock();
    this.document.addEventListener('pointerdown', unlock, true);
    this.document.addEventListener('keydown', unlock, true);
  }

  /** Nombre de valeurs renvoyées par fillFrequencyData (fftSize / 2). */
  get frequencyBinCount(): number {
    return FFT_SIZE / 2;
  }

  /** Appelée par le PlayerService avec son unique élément Audio. */
  attach(element: HTMLMediaElement): void {
    this.element = element;
    this.connectSource();
  }

  /** V2 : valeurs du spectre (0 à 255) pour l'instant présent. */
  fillFrequencyData(array: Uint8Array<ArrayBuffer>): void {
    this.analyser?.getByteFrequencyData(array);
  }

  /** V3 : échantillons du signal (128 = silence) pour l'instant présent. */
  fillTimeDomainData(array: Uint8Array<ArrayBuffer>): void {
    this.analyser?.getByteTimeDomainData(array);
  }

  /** V1 : décode le morceau entier avec le même AudioContext. */
  async decode(blob: Blob): Promise<AudioBuffer | null> {
    if (!this.context) return null;
    const bytes = await blob.arrayBuffer();
    return this.context.decodeAudioData(bytes);
  }

  /**
   * E1, E3 : applique les gains des bandes, la preamp et la balance.
   * Les changements sont progressifs (setTargetAtTime) pour éviter les craquements.
   */
  applyEqualizer(values: EqualizerValues): void {
    this.values = { gains: [...values.gains], preampDb: values.preampDb, balance: values.balance };
    if (!this.context || !this.preamp || !this.panner) return;

    const now = this.context.currentTime;
    this.filters.forEach((filter, index) => {
      filter.gain.setTargetAtTime(this.values.gains[index], now, SMOOTHING_SECONDS);
      this.previewFilters[index].gain.value = this.values.gains[index];
    });
    this.preamp.gain.setTargetAtTime(dbToGain(this.values.preampDb), now, SMOOTHING_SECONDS);
    this.panner.pan.setTargetAtTime(this.values.balance, now, SMOOTHING_SECONDS);
  }

  /**
   * E5 : réponse totale de l'égaliseur en dB pour chaque fréquence
   * (somme des 10 filtres et de la preamp), ou null avant le premier geste.
   */
  frequencyResponse(frequencies: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> | null {
    if (!this.previewFilters.length) return null;
    const total = new Float32Array(frequencies.length).fill(this.values.preampDb);
    const magnitude = new Float32Array(frequencies.length);
    const phase = new Float32Array(frequencies.length);
    for (const filter of this.previewFilters) {
      filter.getFrequencyResponse(frequencies, magnitude, phase);
      for (let i = 0; i < frequencies.length; i++) total[i] += 20 * Math.log10(magnitude[i]);
    }
    return total;
  }

  /** Premier geste : crée le contexte ; gestes suivants : le relance s'il a été suspendu. */
  private unlock(): void {
    if (!this.context) {
      this.createContext();
    } else if (this.context.state === 'suspended') {
      void this.context.resume().catch((error: unknown) => {
        console.error('[AudioGraph] Reprise du contexte impossible', error);
      });
    }
    this.connectSource();
  }

  private createContext(): void {
    const AudioContextClass = globalThis.AudioContext;
    if (!AudioContextClass) {
      console.warn('[AudioGraph] Web Audio non disponible : pas de visualisation ni d\'égaliseur');
      return;
    }
    const context = new AudioContextClass();
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    const eqInput = context.createGain();
    const eqOutput = context.createGain();

    // E3 : preamp et balance ; E1 : un filtre par bande (valeurs gardées appliquées directement).
    const preamp = context.createGain();
    preamp.gain.value = dbToGain(this.values.preampDb);
    const panner = context.createStereoPanner();
    panner.pan.value = this.values.balance;
    const createFilter = (index: number) => {
      const filter = context.createBiquadFilter();
      filter.type = filterTypeFor(index);
      filter.frequency.value = EQ_BANDS[index];
      filter.Q.value = EQ_Q;
      filter.gain.value = this.values.gains[index];
      return filter;
    };
    const filters = EQ_BANDS.map((_, index) => createFilter(index));
    const previewFilters = EQ_BANDS.map((_, index) => createFilter(index));

    // Chaîne : eqInput → preamp → filtres → balance → eqOutput → analyseur → destination.
    eqInput.connect(preamp);
    let previous: AudioNode = preamp;
    for (const filter of filters) {
      previous.connect(filter);
      previous = filter;
    }
    previous.connect(panner);
    panner.connect(eqOutput);
    eqOutput.connect(analyser);
    analyser.connect(context.destination);

    this.context = context;
    this.analyser = analyser;
    this.eqInput = eqInput;
    this.eqOutput = eqOutput;
    this.preamp = preamp;
    this.filters = filters;
    this.previewFilters = previewFilters;
    this.panner = panner;
    this.contextReady.set(true);
    console.debug('[AudioGraph] AudioContext et égaliseur créés');
  }

  /**
   * Branche l'élément audio sur le graphe, une seule fois : createMediaElementSource
   * ne peut pas être appelé deux fois sur le même élément.
   */
  private connectSource(): void {
    if (!this.context || !this.element || !this.eqInput || this.source) return;
    this.source = this.context.createMediaElementSource(this.element);
    this.source.connect(this.eqInput);
    this.ready.set(true);
    console.debug('[AudioGraph] Lecteur branché sur le graphe audio');
  }
}
