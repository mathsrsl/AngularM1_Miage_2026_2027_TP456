import { inject, Injectable, signal } from '@angular/core';
import { AudioGraphService } from './audio-graph.service';
import { clampGain, EQ_BANDS, EQ_PRESETS, PRESET_NAMES, PresetName } from './equalizer-presets';

/** Préréglage affiché : un nom du §7, ou « Personnalisé » après un réglage à la main. */
export type PresetLabel = PresetName | 'Personnalisé';

/** E6 : clé du localStorage. */
const STORAGE_KEY = 'gpc_equalizer';

/**
 * Égaliseur 10 bandes (§7, E1–E6) : état en signals, appliqué au graphe audio
 * partagé et sauvegardé dans le localStorage.
 */
@Injectable({ providedIn: 'root' })
export class EqualizerService {
  private readonly graph = inject(AudioGraphService);

  readonly gains = signal<number[]>([...EQ_PRESETS.Plat]);
  readonly preamp = signal(0);
  readonly balance = signal(0);
  readonly enabled = signal(true);
  readonly preset = signal<PresetLabel>('Plat');

  constructor() {
    this.restore();
    this.apply();
  }

  /** E1 : règle une bande ; le préréglage devient « Personnalisé ». */
  setBand(index: number, db: number): void {
    if (index < 0 || index >= EQ_BANDS.length) return;
    this.gains.update((gains) => gains.map((gain, i) => (i === index ? clampGain(db) : gain)));
    this.preset.set('Personnalisé');
    this.changed();
  }

  /** E2 : applique un préréglage. */
  applyPreset(name: PresetName): void {
    if (!EQ_PRESETS[name]) return;
    this.gains.set([...EQ_PRESETS[name]]);
    this.preset.set(name);
    console.debug('[Equalizer] Préréglage', name);
    this.changed();
  }

  /** E3 : gain de sortie, de −12 à +12 dB. */
  setPreamp(db: number): void {
    this.preamp.set(clampGain(db));
    this.changed();
  }

  /** E3 : balance, de −1 (gauche) à +1 (droite). */
  setBalance(value: number): void {
    this.balance.set(Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0);
    this.changed();
  }

  /** E4 : active ou désactive l'égaliseur, sans perdre les réglages. */
  toggleEnabled(): void {
    this.enabled.update((enabled) => !enabled);
    console.debug('[Equalizer] Égaliseur', this.enabled() ? 'activé' : 'désactivé');
    this.changed();
  }

  /** E4 : bandes à plat, preamp à 0 dB, balance au centre, égaliseur activé. */
  reset(): void {
    this.gains.set([...EQ_PRESETS.Plat]);
    this.preamp.set(0);
    this.balance.set(0);
    this.enabled.set(true);
    this.preset.set('Plat');
    this.changed();
  }

  private changed(): void {
    this.apply();
    this.save();
  }

  /**
   * Envoie au graphe les valeurs effectives. Bypass (choix de l'équipe) : les
   * bandes et la preamp passent à 0 dB, mais la balance reste appliquée.
   */
  private apply(): void {
    const enabled = this.enabled();
    this.graph.applyEqualizer({
      gains: enabled ? this.gains() : EQ_BANDS.map(() => 0),
      preampDb: enabled ? this.preamp() : 0,
      balance: this.balance(),
    });
  }

  /** E6 : relit les réglages sauvegardés ; une valeur invalide est ignorée. */
  private restore(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

      if (Array.isArray(saved.gains) && saved.gains.length === EQ_BANDS.length && saved.gains.every(isNumber)) {
        this.gains.set(saved.gains.map(clampGain));
      }
      if (isNumber(saved.preamp)) this.preamp.set(clampGain(saved.preamp));
      if (isNumber(saved.balance)) this.balance.set(Math.min(1, Math.max(-1, saved.balance)));
      if (typeof saved.enabled === 'boolean') this.enabled.set(saved.enabled);
      if (PRESET_NAMES.includes(saved.preset) || saved.preset === 'Personnalisé') this.preset.set(saved.preset);
    } catch (error) {
      console.warn('[Equalizer] Réglages locaux illisibles : valeurs par défaut', error);
    }
  }

  private save(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          gains: this.gains(),
          preamp: this.preamp(),
          balance: this.balance(),
          enabled: this.enabled(),
          preset: this.preset(),
        }),
      );
    } catch (error) {
      console.warn('[Equalizer] Réglages non sauvegardés', error);
    }
  }
}
