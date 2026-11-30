import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EqualizerService } from './equalizer.service';
import { AudioGraphService, EqualizerValues } from './audio-graph.service';
import { EQ_PRESETS } from './equalizer-presets';

describe('EqualizerService', () => {
  let eq: EqualizerService;
  // Faux graphe : on vérifie seulement les valeurs envoyées (Web Audio absent sous Node).
  const fakeGraph = { applyEqualizer: vi.fn<(values: EqualizerValues) => void>() };

  function lastApplied(): EqualizerValues {
    return fakeGraph.applyEqualizer.mock.calls.at(-1)![0];
  }

  function createService(): EqualizerService {
    return TestBed.runInInjectionContext(() => new EqualizerService());
  }

  beforeEach(() => {
    localStorage.clear();
    fakeGraph.applyEqualizer.mockClear();
    TestBed.configureTestingModule({
      providers: [{ provide: AudioGraphService, useValue: fakeGraph }],
    });
    eq = TestBed.inject(EqualizerService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('démarre à plat et applique ces valeurs au graphe', () => {
    expect(eq.gains()).toEqual(EQ_PRESETS.Plat);
    expect(eq.preset()).toBe('Plat');
    expect(lastApplied()).toEqual({ gains: EQ_PRESETS.Plat, preampDb: 0, balance: 0 });
  });

  it('E2 : un préréglage applique ses gains', () => {
    eq.applyPreset('Rock');

    expect(eq.gains()).toEqual(EQ_PRESETS.Rock);
    expect(eq.preset()).toBe('Rock');
    expect(lastApplied().gains).toEqual(EQ_PRESETS.Rock);
  });

  it('E1 : régler une bande passe en « Personnalisé » et borne la valeur à ±12 dB', () => {
    eq.applyPreset('Jazz');
    eq.setBand(0, 30);

    expect(eq.gains()[0]).toBe(12);
    expect(eq.preset()).toBe('Personnalisé');
    eq.setBand(1, -30);
    expect(eq.gains()[1]).toBe(-12);
  });

  it('E3 : preamp bornée à ±12 dB et balance entre −1 et +1', () => {
    eq.setPreamp(-40);
    eq.setBalance(3);

    expect(eq.preamp()).toBe(-12);
    expect(eq.balance()).toBe(1);
    expect(lastApplied()).toMatchObject({ preampDb: -12, balance: 1 });
  });

  it('E4 : le bypass envoie des bandes et une preamp à 0 dB, garde la balance et les réglages', () => {
    eq.applyPreset('Graves+');
    eq.setPreamp(-3);
    eq.setBalance(-0.5);

    eq.toggleEnabled();

    expect(eq.enabled()).toBe(false);
    expect(lastApplied()).toEqual({ gains: EQ_PRESETS.Plat, preampDb: 0, balance: -0.5 });
    expect(eq.gains()).toEqual(EQ_PRESETS['Graves+']);

    eq.toggleEnabled();
    expect(lastApplied()).toEqual({ gains: EQ_PRESETS['Graves+'], preampDb: -3, balance: -0.5 });
  });

  it('E4 : réinitialiser remet tout à plat et réactive l\'égaliseur', () => {
    eq.applyPreset('Voix');
    eq.setPreamp(5);
    eq.setBalance(0.3);
    eq.toggleEnabled();

    eq.reset();

    expect(eq.gains()).toEqual(EQ_PRESETS.Plat);
    expect(eq.preamp()).toBe(0);
    expect(eq.balance()).toBe(0);
    expect(eq.enabled()).toBe(true);
    expect(eq.preset()).toBe('Plat');
  });

  it('E6 : les réglages sont sauvegardés puis relus par un nouveau service', () => {
    eq.applyPreset('Acoustique');
    eq.setBand(2, 5);
    eq.setPreamp(-2);
    eq.setBalance(0.2);
    eq.toggleEnabled();

    const restored = createService();

    expect(restored.gains()[2]).toBe(5);
    expect(restored.preamp()).toBe(-2);
    expect(restored.balance()).toBe(0.2);
    expect(restored.enabled()).toBe(false);
    expect(restored.preset()).toBe('Personnalisé');
    // Relu désactivé : le graphe reçoit des valeurs plates, avec la balance.
    expect(lastApplied()).toEqual({ gains: EQ_PRESETS.Plat, preampDb: 0, balance: 0.2 });
  });

  it('E6 : des réglages sauvegardés invalides sont ignorés', () => {
    localStorage.setItem(
      'gpc_equalizer',
      JSON.stringify({ gains: [1, 2, 3], preamp: 'fort', balance: null, enabled: 'oui', preset: 'Metal' }),
    );
    const fromInvalid = createService();
    expect(fromInvalid.gains()).toEqual(EQ_PRESETS.Plat);
    expect(fromInvalid.preamp()).toBe(0);
    expect(fromInvalid.enabled()).toBe(true);
    expect(fromInvalid.preset()).toBe('Plat');

    localStorage.setItem('gpc_equalizer', 'pas du json');
    expect(createService().gains()).toEqual(EQ_PRESETS.Plat);
  });
});
