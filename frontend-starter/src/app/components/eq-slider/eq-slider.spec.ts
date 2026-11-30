import { describe, it, expect } from 'vitest';
import { stepValue, valueFromRatio } from './eq-slider';

describe('eq-slider', () => {
  it('stepValue() : flèches haut et droite = +1 dB, bas et gauche = −1 dB', () => {
    expect(stepValue(0, 'ArrowUp', 1, -12, 12)).toBe(1);
    expect(stepValue(0, 'ArrowRight', 1, -12, 12)).toBe(1);
    expect(stepValue(0, 'ArrowDown', 1, -12, 12)).toBe(-1);
    expect(stepValue(0, 'ArrowLeft', 1, -12, 12)).toBe(-1);
  });

  it('stepValue() reste entre le minimum et le maximum, et ignore les autres touches', () => {
    expect(stepValue(12, 'ArrowUp', 1, -12, 12)).toBe(12);
    expect(stepValue(-12, 'ArrowDown', 1, -12, 12)).toBe(-12);
    expect(stepValue(0, 'Enter', 1, -12, 12)).toBeNull();
  });

  it('stepValue() arrondit au pas (balance de 10 % en 10 %)', () => {
    expect(stepValue(0.2, 'ArrowUp', 0.1, -1, 1)).toBe(0.3);
    expect(stepValue(0.95, 'ArrowUp', 0.1, -1, 1)).toBe(1);
  });

  it('valueFromRatio() : 0 = minimum, 0,5 = milieu, 1 = maximum, arrondi au pas', () => {
    expect(valueFromRatio(0, 1, -12, 12)).toBe(-12);
    expect(valueFromRatio(0.5, 1, -12, 12)).toBe(0);
    expect(valueFromRatio(1, 1, -12, 12)).toBe(12);
    expect(valueFromRatio(0.52, 1, -12, 12)).toBe(0);
    expect(valueFromRatio(1.5, 1, -12, 12)).toBe(12);
    expect(valueFromRatio(-0.5, 1, -12, 12)).toBe(-12);
  });
});
