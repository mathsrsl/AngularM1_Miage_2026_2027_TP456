/**
 * Calculs des visualisations (§6), séparés du dessin pour être testés sans navigateur.
 */

/**
 * V1 : réduit le signal décodé à `buckets` pics (valeur absolue maximale de
 * chaque tranche, entre 0 et 1). Calculé une seule fois par morceau.
 */
export function computePeaks(samples: ArrayLike<number>, buckets: number): number[] {
  if (!samples.length || buckets < 1) return [];
  const count = Math.min(buckets, samples.length);
  const size = samples.length / count;
  const peaks: number[] = [];
  for (let bucket = 0; bucket < count; bucket++) {
    const start = Math.floor(bucket * size);
    const end = Math.floor((bucket + 1) * size);
    let max = 0;
    for (let i = start; i < end; i++) {
      const value = Math.abs(samples[i]);
      if (value > max) max = value;
    }
    peaks.push(Math.min(1, max));
  }
  return peaks;
}

/** V2 : regroupe les valeurs du spectre (0 à 255) en `barCount` barres entre 0 et 1. */
export function frequencyBars(data: ArrayLike<number>, barCount: number): number[] {
  if (!data.length || barCount < 1) return [];
  const count = Math.min(barCount, data.length);
  const size = data.length / count;
  const bars: number[] = [];
  for (let bar = 0; bar < count; bar++) {
    const start = Math.floor(bar * size);
    const end = Math.floor((bar + 1) * size);
    let sum = 0;
    for (let i = start; i < end; i++) sum += data[i];
    bars.push(sum / (end - start) / 255);
  }
  return bars;
}

/**
 * V3 : transforme les échantillons (0 à 255, 128 = silence) en points du canvas.
 * Le silence est dessiné au milieu de la hauteur.
 */
export function oscilloscopePoints(
  data: ArrayLike<number>,
  width: number,
  height: number,
): Array<{ x: number; y: number }> {
  if (!data.length) return [];
  const step = data.length > 1 ? width / (data.length - 1) : 0;
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < data.length; i++) {
    points.push({ x: i * step, y: (1 - data[i] / 255) * height });
  }
  return points;
}

/** V1 : position d'un clic sur la forme d'onde, entre 0 (début) et 1 (fin). */
export function seekRatio(offsetX: number, width: number): number {
  if (width <= 0) return 0;
  return Math.min(1, Math.max(0, offsetX / width));
}
