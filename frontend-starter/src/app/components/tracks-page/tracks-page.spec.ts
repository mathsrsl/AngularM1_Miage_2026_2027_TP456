import '../../../test-setup';
import { TestBed } from '@angular/core/testing';
import { ChangeDetectorRef, ElementRef } from '@angular/core';
import { HttpResponse } from '@angular/common/http';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { of } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Track } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';
import { FriendshipService } from '../../shared/services/friendship.service';
import { ShareService } from '../../shared/services/share.service';
import { PlayerService } from '../../shared/services/player.service';
import { TracksPageComponent } from './tracks-page';

const track: Track = {
  id: 'track-1', title: 'Blues', description: '', tags: [], visibility: 'private',
  duration: null, hasCover: false, originalName: 'blues.mp3', mimeType: 'audio/mpeg',
  size: 5, createdAt: '2026-01-01',
};

describe('TracksPageComponent', () => {
  let component: TracksPageComponent;
  let tracks: {
    list: ReturnType<typeof vi.fn>;
    upload: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    download: ReturnType<typeof vi.fn>;
    cover: ReturnType<typeof vi.fn>;
  };
  let player: { forget: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    tracks = {
      list: vi.fn(() => of({ items: [], page: 1, limit: 5, total: 0, pages: 1 })),
      upload: vi.fn(() => of(new HttpResponse({ body: track }))),
      delete: vi.fn(() => of(void 0)),
      download: vi.fn(),
      cover: vi.fn(() => of(new Blob())),
    };
    player = { forget: vi.fn() };
    snackBar = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: TrackService, useValue: tracks },
        { provide: FriendshipService, useValue: { list: vi.fn(() => of({ items: [] })) } },
        { provide: ShareService, useValue: {} },
        { provide: PlayerService, useValue: player },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: ChangeDetectorRef, useValue: { markForCheck: vi.fn() } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new TracksPageComponent());
  });

  afterEach(() => TestBed.resetTestingModule());

  it('refuse un PDF et un fichier audio supérieur à 25 Mo', () => {
    const pdfInput = { files: [new File(['pdf'], 'document.pdf', { type: 'application/pdf' })], value: 'document.pdf' };
    component.audioInput = { nativeElement: pdfInput } as unknown as ElementRef<HTMLInputElement>;
    component.chooseAudio({ target: pdfInput } as unknown as Event);
    expect(component.selectedAudio()).toBeNull();
    expect(component.audioFileError()).toContain('MP3, WAV, OGG ou M4A');
    expect(pdfInput.value).toBe('');

    const largeInput = {
      files: [new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'long.mp3', { type: 'audio/mpeg' })],
      value: 'long.mp3',
    };
    component.chooseAudio({ target: largeInput } as unknown as Event);
    expect(component.selectedAudio()).toBeNull();
    expect(component.audioFileError()).toContain('25 Mo');
  });

  it('n’envoie pas le formulaire si aucun fichier audio valide n’est choisi', () => {
    component.upload();

    expect(component.audioFileError()).toContain('Sélectionnez un fichier audio');
    expect(tracks.upload).not.toHaveBeenCalled();
  });

  it('valide le titre et les tags avant upload', () => {
    component.selectedAudio.set(new File(['audio'], 'blues.mp3', { type: 'audio/mpeg' }));
    component.uploadForm.controls.title.setValue('');
    component.uploadForm.controls.tags.setValue(Array.from({ length: 11 }, () => 'rock').join(', '));

    component.upload();

    expect(component.uploadForm.invalid).toBe(true);
    expect(tracks.upload).not.toHaveBeenCalled();
  });

  it('envoie un formulaire valide et signale la réussite', () => {
    const audio = new File(['audio'], 'blues.mp3', { type: 'audio/mpeg' });
    component.selectedAudio.set(audio);
    component.uploadForm.setValue({
      title: ' Blues ', description: ' Prise du soir ', tags: 'rock, guitare',
      visibility: 'public', duration: null,
    });

    component.upload();

    expect(tracks.upload).toHaveBeenCalledWith({
      audio, title: 'Blues', description: 'Prise du soir',
      tags: ['rock', 'guitare'], visibility: 'public', duration: null, cover: null,
    });
    expect(component.uploadSuccess()).toContain('importée avec succès');
    expect(component.uploading()).toBe(false);
  });

  it('attend la confirmation avant de supprimer une piste et retire ensuite la piste du lecteur', () => {
    component.askDelete(track);
    expect(component.pendingDelete()).toBe(track);
    expect(tracks.delete).not.toHaveBeenCalled();

    component.confirmDelete();

    expect(component.pendingDelete()).toBeNull();
    expect(tracks.delete).toHaveBeenCalledWith(track.id);
    expect(player.forget).toHaveBeenCalledWith(track.id);
    expect(snackBar.open).toHaveBeenCalled();
  });
});
