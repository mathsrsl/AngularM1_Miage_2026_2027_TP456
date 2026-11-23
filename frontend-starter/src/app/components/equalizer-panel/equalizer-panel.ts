import { Component, effect, ElementRef, inject, untracked, viewChild } from '@angular/core';
import { AudioGraphService } from '../../shared/services/audio-graph.service';
import { EqualizerService } from '../../shared/services/equalizer.service';
import { EQ_BANDS, EQ_MAX_DB, EQ_MIN_DB, PRESET_NAMES, PresetName } from '../../shared/services/equalizer-presets';
import { EqSliderComponent } from '../eq-slider/eq-slider';

/** E5 : la courbe couvre 20 Hz à 20 kHz, sur une échelle logarithmique. */
const CURVE_POINTS = 200;
const CURVE_MIN_HZ = 20;
const CURVE_MAX_HZ = 20000;
const CURVE_FREQUENCIES = new Float32Array(
  Array.from({ length: CURVE_POINTS }, (_, i) =>
    CURVE_MIN_HZ * (CURVE_MAX_HZ / CURVE_MIN_HZ) ** (i / (CURVE_POINTS - 1))),
);

/** Égaliseur 10 bandes (§7) : curseurs, préréglages, preamp, balance, bypass et courbe de réponse. */
@Component({
  selector: 'app-equalizer-panel',
  imports: [EqSliderComponent],
  templateUrl: './equalizer-panel.html',
  styleUrl: './equalizer-panel.css',
})
export class EqualizerPanelComponent {
  readonly eq = inject(EqualizerService);
  private readonly graph = inject(AudioGraphService);
  private readonly curveCanvas = viewChild<ElementRef<HTMLCanvasElement>>('curve');

  readonly bands = EQ_BANDS;
  readonly presets = PRESET_NAMES;
  readonly contextReady = this.graph.contextReady;

  constructor() {
    // E5 : la courbe est redessinée à chaque changement de réglage.
    effect(() => {
      this.eq.gains();
      this.eq.preamp();
      this.eq.enabled();
      const ready = this.graph.contextReady();
      const canvas = this.curveCanvas()?.nativeElement;
      if (canvas && ready) untracked(() => this.drawCurve(canvas));
    });
  }

  /** « 1 k », « 500 »… pour les étiquettes des bandes. */
  bandLabel(frequency: number): string {
    return frequency >= 1000 ? `${frequency / 1000} k` : String(frequency);
  }

  dbText(db: number): string {
    return `${db > 0 ? '+' : ''}${db} dB`;
  }

  balanceText(balance: number): string {
    if (balance === 0) return 'Centre';
    const percent = Math.round(Math.abs(balance) * 100);
    return `${percent} % ${balance < 0 ? 'gauche' : 'droite'}`;
  }

  onPresetChange(event: Event): void {
    const name = (event.target as HTMLSelectElement).value as PresetName;
    if (this.presets.includes(name)) this.eq.applyPreset(name);
  }

  private drawCurve(canvas: HTMLCanvasElement): void {
    const response = this.graph.frequencyResponse(CURVE_FREQUENCIES);
    const context = canvas.getContext('2d');
    if (!response || !context) return;

    const ratio = globalThis.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    // Axe 0 dB au milieu ; la courbe est bornée à ±12 dB.
    const yFor = (db: number) => {
      const bounded = Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, db));
      return height / 2 - (bounded / EQ_MAX_DB) * (height / 2);
    };
    context.strokeStyle = '#276c57';
    context.beginPath();
    context.moveTo(0, yFor(0));
    context.lineTo(width, yFor(0));
    context.stroke();

    context.strokeStyle = '#9fe3c8';
    context.lineWidth = 2;
    context.beginPath();
    response.forEach((db, index) => {
      const x = (index / (CURVE_POINTS - 1)) * width;
      if (index) context.lineTo(x, yFor(db));
      else context.moveTo(x, yFor(db));
    });
    context.stroke();
  }
}
