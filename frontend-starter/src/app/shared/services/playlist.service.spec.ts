import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { PlaylistService } from './playlist.service';

describe('PlaylistService', () => {
  let service: PlaylistService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PlaylistService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PlaylistService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('list() lit GET /api/playlists avec page et limit', () => {
    service.list(2).subscribe();

    const req = httpTesting.expectOne((r) => r.url === '/api/playlists');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('limit')).toBe('10');
    req.flush({ items: [], page: 2, limit: 10, total: 0, pages: 1 });
  });

  it('create() envoie POST /api/playlists avec les champs', () => {
    service.create({ name: 'Jazz', visibility: 'public' }).subscribe();

    const req = httpTesting.expectOne('/api/playlists');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Jazz', visibility: 'public' });
    req.flush({});
  });

  it('get(), update() et delete() utilisent /api/playlists/:id', () => {
    service.get('p1').subscribe();
    service.update('p1', { name: 'Rock' }).subscribe();
    service.delete('p1').subscribe();

    const requests = httpTesting.match('/api/playlists/p1');
    expect(requests.map((req) => req.request.method)).toEqual(['GET', 'PATCH', 'DELETE']);
    expect(requests[1].request.body).toEqual({ name: 'Rock' });
    requests.forEach((req) => req.flush({}));
  });

  it('addTrack() envoie POST /api/playlists/:id/tracks avec trackId', () => {
    service.addTrack('p1', 't1').subscribe();

    const req = httpTesting.expectOne('/api/playlists/p1/tracks');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ trackId: 't1' });
    req.flush({});
  });

  it('removeTrack() envoie DELETE /api/playlists/:id/tracks/:position', () => {
    service.removeTrack('p1', 3).subscribe();

    const req = httpTesting.expectOne('/api/playlists/p1/tracks/3');
    expect(req.request.method).toBe('DELETE');
    req.flush({});
  });

  it('reorder() envoie PUT /api/playlists/:id/order avec trackIds', () => {
    service.reorder('p1', ['t2', 't1', 't2']).subscribe();

    const req = httpTesting.expectOne('/api/playlists/p1/order');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ trackIds: ['t2', 't1', 't2'] });
    req.flush({});
  });

  it('publicOf() lit GET /api/users/:id/playlists', () => {
    let count = -1;
    service.publicOf('u1').subscribe((response) => (count = response.items.length));

    const req = httpTesting.expectOne('/api/users/u1/playlists');
    expect(req.request.method).toBe('GET');
    req.flush({ items: [{ id: 'p1' }] });
    expect(count).toBe(1);
  });
});
