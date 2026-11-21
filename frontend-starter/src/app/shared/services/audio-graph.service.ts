import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** §6 : taille de la FFT de l'analyseur (1024 valeurs de fréquence). */
export const FFT_SIZE = 2048;

/**
 * Graphe Web Audio partagé (§6, V1–V3).
 * Un seul AudioContext pour toute l'application, créé au premier geste de
 * l'utilisateur (règle d'autoplay des navigateurs). Graphe :
 *
 *   MediaElementSource → eqInput → (égaliseur, phase 7) → eqOutput → Analyser → destination
 *
 * En phase 6, eqInput est relié directement à eqOutput.
 */
@Injectable({ providedIn: 'root' })
export class AudioGraphService {
  private readonly document = inject(DOCUMENT);

  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  /** Points d'insertion de l'égaliseur. */
  private eqInput: GainNode | null = null;
  private eqOutput: GainNode | null = null;
  /** Élément audio du PlayerService, et sa source (créée une seule fois). */
  private element: HTMLMediaElement | null = null;
  private source: MediaElementAudioSourceNode | null = null;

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
      console.warn('[AudioGraph] Web Audio non disponible : pas de visualisation');
      return;
    }
    const context = new AudioContextClass();
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    const eqInput = context.createGain();
    const eqOutput = context.createGain();

    // Phase 6 : pas encore d'égaliseur entre l'entrée et la sortie.
    eqInput.connect(eqOutput);
    eqOutput.connect(analyser);
    analyser.connect(context.destination);

    this.context = context;
    this.analyser = analyser;
    this.eqInput = eqInput;
    this.eqOutput = eqOutput;
    console.debug('[AudioGraph] AudioContext créé');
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
