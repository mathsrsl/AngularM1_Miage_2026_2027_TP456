/** E1 : fréquences centrales des 10 bandes, en Hz. */
export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

/** E1 : plage de réglage des bandes et de la preamp, en dB. */
export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

/** §7 : facteur de qualité des filtres. */
export const EQ_Q = 1.4;

export type PresetName = 'Plat' | 'Rock' | 'Jazz' | 'Acoustique' | 'Graves+' | 'Voix';

/**
 * E2 : préréglages, en dB, de 32 Hz à 16 kHz.
 * Le §7 ne donne que les noms : ces valeurs sont un choix de l'équipe.
 */
export const EQ_PRESETS: Record<PresetName, number[]> = {
  Plat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Rock: [5, 4, 3, 1, -1, -1, 1, 3, 4, 5],
  Jazz: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  Acoustique: [3, 3, 2, 1, 1, 1, 2, 3, 3, 2],
  'Graves+': [8, 6, 4, 2, 0, 0, 0, 0, 0, 0],
  Voix: [-3, -2, -1, 1, 3, 4, 4, 2, 0, -2],
};

export const PRESET_NAMES = Object.keys(EQ_PRESETS) as PresetName[];

/** §7 : lowshelf pour la première bande, highshelf pour la dernière, peaking pour les autres. */
export function filterTypeFor(index: number): BiquadFilterType {
  if (index === 0) return 'lowshelf';
  if (index === EQ_BANDS.length - 1) return 'highshelf';
  return 'peaking';
}

/** Garde un gain entre −12 et +12 dB (une valeur invalide devient 0). */
export function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, value));
}

/** Convertit des décibels en gain linéaire (pour un GainNode). */
export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}
