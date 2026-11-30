import { describe, it, expect } from 'vitest';
import { computePeaks, frequencyBars, oscilloscopePoints, seekRatio } from './visualizer-math';

describe('visualizer-math', () => {
  it('computePeaks() garde la valeur absolue maximale de chaque tranche (V1)', () => {
    expect(computePeaks([0.1, -0.8, 0.3, 0.2], 2)).toEqual([0.8, 0.3]);
    expect(computePeaks([0.5, -0.5], 10)).toEqual([0.5, 0.5]);
    expect(computePeaks([], 10)).toEqual([]);
  });

  it('computePeaks() renvoie toujours le nombre de tranches demandé, entre 0 et 1', () => {
    const samples = Array.from({ length: 44100 }, (_, i) => Math.sin(i / 10) * 1.2);
    const peaks = computePeaks(samples, 500);

    expect(peaks.length).toBe(500);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(1);
    expect(Math.min(...peaks)).toBeGreaterThanOrEqual(0);
  });

  it('frequencyBars() fait la moyenne de chaque groupe, ramenée entre 0 et 1 (V2)', () => {
    expect(frequencyBars([255, 255, 0, 0], 2)).toEqual([1, 0]);
    expect(frequencyBars(new Uint8Array(1024).fill(51), 64).every((bar) => bar === 0.2)).toBe(true);
    expect(frequencyBars([], 8)).toEqual([]);
  });

  it('oscilloscopePoints() place le silence au milieu et couvre toute la largeur (V3)', () => {
    const points = oscilloscopePoints([0, 127.5, 255], 100, 50);

    expect(points.map((point) => point.x)).toEqual([0, 50, 100]);
    expect(points.map((point) => point.y)).toEqual([50, 25, 0]);
  });

  it('seekRatio() borne la position du clic entre 0 et 1 (V1)', () => {
    expect(seekRatio(50, 200)).toBe(0.25);
    expect(seekRatio(-10, 200)).toBe(0);
    expect(seekRatio(300, 200)).toBe(1);
    expect(seekRatio(10, 0)).toBe(0);
  });
});
