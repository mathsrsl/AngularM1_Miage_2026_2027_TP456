import { Component, DOCUMENT, effect, ElementRef, inject, OnDestroy, signal, untracked, viewChild } from '@angular/core';
import { AudioGraphService, FFT_SIZE } from '../../shared/services/audio-graph.service';
import { PlayerService } from '../../shared/services/player.service';
import { computePeaks, frequencyBars, oscilloscopePoints, seekRatio } from '../../shared/services/visualizer-math';

/** Couleurs de la DA (vert foncé du lecteur, vert clair des éléments actifs). */
const COLORS = {
  played: '#9fe3c8',
  unplayed: '#4f8f7a',
  bars: '#9fe3c8',
  line: '#9fe3c8',
};
const WAVEFORM_BUCKETS = 600;
const SPECTRUM_BARS = 64;

/**
 * Visualisations du morceau en cours (§6) :
 * V1 forme d'onde (calculée une fois, cliquable), V2 spectre et V3 oscilloscope en temps réel.
 */
@Component({
  selector: 'app-audio-visualizer',
  templateUrl: './audio-visualizer.html',
  styleUrl: './audio-visualizer.css',
})
export class AudioVisualizerComponent implements OnDestroy {
  readonly player = inject(PlayerService);
  private readonly graph = inject(AudioGraphService);
  private readonly document = inject(DOCUMENT);

  private readonly waveformCanvas = viewChild<ElementRef<HTMLCanvasElement>>('waveform');
  private readonly spectrumCanvas = viewChild<ElementRef<HTMLCanvasElement>>('spectrum');
  private readonly scopeCanvas = viewChild<ElementRef<HTMLCanvasElement>>('scope');

  readonly peaks = signal<number[]>([]);
  readonly decoding = signal(false);
  readonly hidden = signal(this.document.hidden);
  readonly reducedMotion = signal(false);
  readonly ready = this.graph.ready;

  // Tableaux créés une seule fois et réutilisés à chaque image (objectif : 60 images/s).
  private readonly frequencies = new Uint8Array(this.graph.frequencyBinCount);
  private readonly samples = new Uint8Array(FFT_SIZE);
  private frameId: number | null = null;
  private decodedBlob: Blob | null = null;
  private decodeId = 0;
  private readonly motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;

  private readonly onVisibilityChange = () => this.hidden.set(this.document.hidden);
  private readonly onMotionChange = (event: MediaQueryListEvent) => this.reducedMotion.set(event.matches);

  constructor() {
    // §6 : le dessin s'arrête quand l'onglet est caché.
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    // §6 : avec prefers-reduced-motion, une forme d'onde fixe remplace les animations.
    if (this.motionQuery) {
      this.reducedMotion.set(this.motionQuery.matches);
      this.motionQuery.addEventListener('change', this.onMotionChange);
    }

    // V1 : forme d'onde calculée une seule fois par morceau.
    effect(() => {
      const blob = this.player.currentBlob();
      const ready = this.graph.ready();
      untracked(() => this.computeWaveform(blob, ready));
    });

    // V1 : redessinée quand la position change (partie jouée en clair).
    effect(() => {
      const canvas = this.waveformCanvas()?.nativeElement;
      const duration = this.player.duration();
      const progress = duration > 0 ? this.player.currentTime() / duration : 0;
      const peaks = this.peaks();
      if (canvas) untracked(() => this.drawWaveform(canvas, peaks, progress));
    });

    // V2, V3 : animation seulement en lecture, onglet visible et sans préférence de mouvement réduit.
    effect(() => {
      const animate = this.player.playing()
        && !this.hidden()
        && !this.reducedMotion()
        && this.graph.ready()
        && Boolean(this.spectrumCanvas());
      untracked(() => (animate ? this.startLoop() : this.stopLoop()));
    });
  }

  ngOnDestroy(): void {
    this.stopLoop();
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
  }

  /** V1 : un clic sur la forme d'onde déplace la lecture. */
  onWaveformClick(event: MouseEvent): void {
    const canvas = event.currentTarget as HTMLCanvasElement;
    this.player.seek(seekRatio(event.offsetX, canvas.clientWidth) * this.player.duration());
  }

  private computeWaveform(blob: Blob | null, ready: boolean): void {
    if (!blob) {
      this.decodedBlob = null;
      this.peaks.set([]);
      return;
    }
    if (!ready || blob === this.decodedBlob) return;

    this.decodedBlob = blob;
    const decodeId = ++this.decodeId;
    this.decoding.set(true);
    this.graph
      .decode(blob)
      .then((buffer) => {
        if (decodeId !== this.decodeId || !buffer) return;
        this.peaks.set(computePeaks(buffer.getChannelData(0), WAVEFORM_BUCKETS));
        console.debug('[AudioVisualizer] Forme d\'onde calculée');
      })
      .catch((error: unknown) => {
        console.error('[AudioVisualizer] Décodage impossible', error);
        if (decodeId === this.decodeId) this.peaks.set([]);
      })
      .finally(() => {
        if (decodeId === this.decodeId) this.decoding.set(false);
      });
  }

  private startLoop(): void {
    if (this.frameId !== null) return;
    const frame = () => {
      this.drawSpectrum();
      this.drawScope();
      this.frameId = requestAnimationFrame(frame);
    };
    this.frameId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private drawWaveform(canvas: HTMLCanvasElement, peaks: number[], progress: number): void {
    const area = this.prepare(canvas);
    if (!area || !peaks.length) return;
    const { context, width, height } = area;
    const barWidth = width / peaks.length;
    peaks.forEach((peak, index) => {
      const x = index * barWidth;
      const barHeight = Math.max(1, peak * height);
      context.fillStyle = x / width < progress ? COLORS.played : COLORS.unplayed;
      context.fillRect(x, (height - barHeight) / 2, Math.max(1, barWidth - 0.5), barHeight);
    });
  }

  /** V2 : barres du spectre, à partir de getByteFrequencyData. */
  private drawSpectrum(): void {
    const canvas = this.spectrumCanvas()?.nativeElement;
    const area = canvas ? this.prepare(canvas) : null;
    if (!area) return;
    const { context, width, height } = area;
    this.graph.fillFrequencyData(this.frequencies);
    const bars = frequencyBars(this.frequencies, SPECTRUM_BARS);
    const barWidth = width / bars.length;
    context.fillStyle = COLORS.bars;
    bars.forEach((bar, index) => {
      const barHeight = bar * height;
      context.fillRect(index * barWidth, height - barHeight, Math.max(1, barWidth - 2), barHeight);
    });
  }

  /** V3 : oscilloscope, à partir de getByteTimeDomainData. */
  private drawScope(): void {
    const canvas = this.scopeCanvas()?.nativeElement;
    const area = canvas ? this.prepare(canvas) : null;
    if (!area) return;
    const { context, width, height } = area;
    this.graph.fillTimeDomainData(this.samples);
    const points = oscilloscopePoints(this.samples, width, height);
    context.strokeStyle = COLORS.line;
    context.lineWidth = 2;
    context.beginPath();
    points.forEach((point, index) => (index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)));
    context.stroke();
  }

  /** Adapte la taille du canvas à l'écran (écrans haute densité) et l'efface. */
  private prepare(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) return null;
    const ratio = globalThis.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    return { context, width, height };
  }
}
