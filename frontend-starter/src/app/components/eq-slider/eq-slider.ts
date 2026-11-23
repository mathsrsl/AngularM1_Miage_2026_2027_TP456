import { Component, computed, input, model } from '@angular/core';

/**
 * Valeur après une touche du clavier : flèches haut/droite = +step, bas/gauche = −step.
 * Renvoie null pour une autre touche. Le résultat reste entre min et max.
 */
export function stepValue(value: number, key: string, step: number, min: number, max: number): number | null {
  let next: number;
  if (key === 'ArrowUp' || key === 'ArrowRight') next = value + step;
  else if (key === 'ArrowDown' || key === 'ArrowLeft') next = value - step;
  else return null;
  // Arrondi au pas, pour éviter les erreurs de virgule (0.1 + 0.2…).
  const rounded = Math.round(next / step) * step;
  return Math.min(max, Math.max(min, Number(rounded.toFixed(4))));
}

/**
 * Valeur correspondant à une position sur le curseur, de 0 (min) à 1 (max),
 * arrondie au pas.
 */
export function valueFromRatio(ratio: number, step: number, min: number, max: number): number {
  const bounded = Math.min(1, Math.max(0, ratio));
  const raw = min + bounded * (max - min);
  const rounded = Math.round(raw / step) * step;
  return Math.min(max, Math.max(min, Number(rounded.toFixed(4))));
}

/**
 * Curseur personnalisé de l'égaliseur (§7) : clavier (flèches, ±1 pas),
 * souris ou tactile (glisser), double-clic pour revenir à la valeur par défaut.
 */
@Component({
  selector: 'app-eq-slider',
  templateUrl: './eq-slider.html',
  styleUrl: './eq-slider.css',
  host: {
    '[class.vertical]': 'vertical()',
  },
})
export class EqSliderComponent {
  readonly value = model.required<number>();
  readonly label = input.required<string>();
  readonly min = input(-12);
  readonly max = input(12);
  readonly step = input(1);
  readonly defaultValue = input(0);
  readonly vertical = input(true);
  /** Texte lu par les lecteurs d'écran, par exemple « +3 dB ». */
  readonly valueText = input<string>('');
  readonly disabled = input(false);

  /** Position de la poignée, en pourcentage. */
  readonly percent = computed(() => ((this.value() - this.min()) / (this.max() - this.min())) * 100);

  onKeydown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    const next = stepValue(this.value(), event.key, this.step(), this.min(), this.max());
    if (next === null) return;
    // La touche ne doit pas aussi faire défiler la page ni déclencher les raccourcis du lecteur.
    event.preventDefault();
    event.stopPropagation();
    this.value.set(next);
  }

  /** §7 : double-cliquer remet le curseur à 0 dB (valeur par défaut). */
  onDoubleClick(): void {
    if (!this.disabled()) this.value.set(this.defaultValue());
  }

  onPointerDown(event: PointerEvent): void {
    if (this.disabled()) return;
    const track = event.currentTarget as HTMLElement;
    track.setPointerCapture?.(event.pointerId);
    track.focus();
    this.updateFromPointer(event, track);
  }

  onPointerMove(event: PointerEvent): void {
    const track = event.currentTarget as HTMLElement;
    if (this.disabled() || !track.hasPointerCapture?.(event.pointerId)) return;
    this.updateFromPointer(event, track);
  }

  private updateFromPointer(event: PointerEvent, track: HTMLElement): void {
    const rect = track.getBoundingClientRect();
    // Vertical : le haut vaut le maximum ; horizontal : la droite vaut le maximum.
    const ratio = this.vertical()
      ? (rect.bottom - event.clientY) / rect.height
      : (event.clientX - rect.left) / rect.width;
    this.value.set(valueFromRatio(ratio, this.step(), this.min(), this.max()));
  }
}
