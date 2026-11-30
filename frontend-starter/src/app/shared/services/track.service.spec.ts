import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TrackService } from './track.service';

describe('TrackService', () => {
  let service: TrackService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TrackService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(TrackService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('list() transmet page et limit', () => {
    service.list(2, 10).subscribe();

    const req = httpTesting.expectOne('/api/tracks?page=2&limit=10');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('10');

    req.flush({ items: [], total: 0, page: 2, pages: 1, limit: 10 });
  });

  it('delete() appelle DELETE /api/tracks/:id', () => {
    service.delete('track-123').subscribe();

    const req = httpTesting.expectOne('/api/tracks/track-123');
    expect(req.request.method).toBe('DELETE');

    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('audio() lit la piste sous forme de blob', () => {
    service.audio('track-123').subscribe();

    const req = httpTesting.expectOne('/api/tracks/track-123/audio');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['audio']));
  });

  it('cover() lit la pochette sous forme de blob', () => {
    service.cover('track-123').subscribe();

    const req = httpTesting.expectOne('/api/tracks/track-123/cover');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['image'], { type: 'image/png' }));
  });

  it('download() demande le fichier original et conserve les en-têtes HTTP', () => {
    service.download('track-123').subscribe((response) => {
      expect(response.headers.get('Content-Disposition')).toContain('attachment');
      expect(response.body).toBeInstanceOf(Blob);
    });

    const req = httpTesting.expectOne('/api/tracks/track-123/download');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['audio']), {
      headers: { 'Content-Disposition': 'attachment; filename="original.mp3"' },
    });
  });

  it('upload() transmet les métadonnées et fichiers dans FormData avec progression', () => {
    const audio = new File(['audio'], 'blues.mp3', { type: 'audio/mpeg' });
    const cover = new File(['cover'], 'cover.png', { type: 'image/png' });

    service.upload({
      audio,
      title: 'Blues',
      description: 'Prise du soir',
      tags: ['rock', 'guitare'],
      visibility: 'public',
      duration: 128.5,
      cover,
    }).subscribe();

    const req = httpTesting.expectOne('/api/tracks');
    expect(req.request.method).toBe('POST');
    expect(req.request.reportProgress).toBe(true);
    expect(req.request.body).toBeInstanceOf(FormData);

    const body = req.request.body as FormData;
    expect(body.get('audio')).toBe(audio);
    expect(body.get('title')).toBe('Blues');
    expect(body.get('description')).toBe('Prise du soir');
    expect(body.get('tags')).toBe('["rock","guitare"]');
    expect(body.get('visibility')).toBe('public');
    expect(body.get('duration')).toBe('128.5');
    expect(body.get('cover')).toBe(cover);

    req.flush({
      id: 'track-456',
      title: 'Blues',
      description: 'Prise du soir',
      tags: ['rock', 'guitare'],
      visibility: 'public',
      duration: 128.5,
      hasCover: true,
      originalName: 'blues.mp3',
      mimeType: 'audio/mpeg',
      size: 5,
      createdAt: '2026-11-24',
    });
  });

  it('recent() lit GET /api/tracks/recent avec limit=10 par défaut', () => {
    let count = 0;
    service.recent().subscribe((response) => (count = response.items.length));

    const req = httpTesting.expectOne((r) => r.url === '/api/tracks/recent');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('limit')).toBe('10');

    req.flush({ items: [{ track: { id: 't1' }, owner: { id: 'u1', name: 'Alice', hasAvatar: false } }] });
    expect(count).toBe(1);
  });
});
