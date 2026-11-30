import '../../../test-setup';
import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { TrackService } from '../../shared/services/track.service';
import { PlayerService } from '../../shared/services/player.service';
import { RecentTracksComponent } from './recent-tracks';

describe('RecentTracksComponent', () => {
  let component: RecentTracksComponent;
  let recent: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    recent = vi.fn(() => of({ items: [] }));
    TestBed.configureTestingModule({
      providers: [
        { provide: TrackService, useValue: { recent, cover: vi.fn() } },
        { provide: PlayerService, useValue: {} },
      ],
    });
    component = TestBed.runInInjectionContext(() => new RecentTracksComponent());
  });

  afterEach(() => TestBed.resetTestingModule());

  it('charge les dix pistes récentes et stocke la réponse', () => {
    const items = [{
      track: {
        id: 'track-1', title: 'Blues', description: '', tags: [], visibility: 'public' as const,
        duration: null, hasCover: false, originalName: 'blues.mp3', mimeType: 'audio/mpeg', size: 5,
        createdAt: '2026-01-01', ownerId: 'user-1',
      },
      owner: { id: 'user-1', name: 'Alice', hasAvatar: false },
    }];
    recent.mockReturnValue(of({ items }));

    component.ngOnInit();

    expect(recent).toHaveBeenCalledWith(10);
    expect(component.items()).toEqual(items);
    expect(component.loading()).toBe(false);
  });

  it('affiche un état d’erreur si le chargement échoue', () => {
    recent.mockReturnValue(throwError(() => new Error('hors ligne')));

    component.ngOnInit();

    expect(component.loading()).toBe(false);
    expect(component.error()).toContain('Impossible de charger');
  });
});
