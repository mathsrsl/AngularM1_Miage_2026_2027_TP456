import { describe, it, expect } from 'vitest';
import { clampGain, dbToGain, EQ_BANDS, EQ_PRESETS, filterTypeFor, PRESET_NAMES } from './equalizer-presets';

describe('equalizer-presets', () => {
  it('E1 : 10 bandes de 32 Hz à 16 kHz', () => {
    expect([...EQ_BANDS]).toEqual([32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
  });

  it('E2 : les 6 préréglages du §7 ont 10 valeurs entre −12 et +12 dB', () => {
    expect(PRESET_NAMES).toEqual(['Plat', 'Rock', 'Jazz', 'Acoustique', 'Graves+', 'Voix']);
    for (const name of PRESET_NAMES) {
      const gains = EQ_PRESETS[name];
      expect(gains.length).toBe(10);
      expect(gains.every((gain) => gain >= -12 && gain <= 12)).toBe(true);
    }
    expect(EQ_PRESETS.Plat.every((gain) => gain === 0)).toBe(true);
  });

  it('type de filtre : lowshelf, puis peaking, puis highshelf', () => {
    expect(filterTypeFor(0)).toBe('lowshelf');
    expect(filterTypeFor(5)).toBe('peaking');
    expect(filterTypeFor(9)).toBe('highshelf');
  });

  it('clampGain() borne un gain entre −12 et +12 dB', () => {
    expect(clampGain(20)).toBe(12);
    expect(clampGain(-20)).toBe(-12);
    expect(clampGain(3.5)).toBe(3.5);
    expect(clampGain(Number.NaN)).toBe(0);
  });

  it('dbToGain() convertit les décibels en gain linéaire', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(20)).toBeCloseTo(10);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
  });
});
