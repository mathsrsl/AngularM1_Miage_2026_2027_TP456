import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ConfirmDialogComponent } from './confirm-dialog';

// L'environnement de test n'a pas de vrai DOM : on crée la classe dans un
// contexte d'injection et on appelle ses méthodes, sans afficher le template.
describe('ConfirmDialogComponent', () => {
  let dialog: ConfirmDialogComponent;

  beforeEach(() => {
    dialog = TestBed.runInInjectionContext(() => new ConfirmDialogComponent());
  });

  afterEach(() => TestBed.resetTestingModule());

  it('confirm() émet "confirmed" et pas "cancelled"', () => {
    let confirmed = 0;
    let cancelled = 0;
    dialog.confirmed.subscribe(() => confirmed++);
    dialog.cancelled.subscribe(() => cancelled++);

    dialog.confirm();

    expect(confirmed).toBe(1);
    expect(cancelled).toBe(0);
  });

  it('cancel() (bouton Annuler, Échap ou clic à côté) émet "cancelled"', () => {
    let confirmed = 0;
    let cancelled = 0;
    dialog.confirmed.subscribe(() => confirmed++);
    dialog.cancelled.subscribe(() => cancelled++);

    dialog.cancel();

    expect(cancelled).toBe(1);
    expect(confirmed).toBe(0);
  });

  it('le libellé du bouton de confirmation vaut « Confirmer » par défaut', () => {
    expect(dialog.confirmLabel()).toBe('Confirmer');
  });
});
