import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [UserService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UserService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('uploadAvatar() envoie un multipart PUT /api/users/me/avatar', () => {
    const file = new File(['image'], 'moi.png', { type: 'image/png' });
    service.uploadAvatar(file).subscribe();

    const req = httpTesting.expectOne('/api/users/me/avatar');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body instanceof FormData).toBe(true);
    expect((req.request.body as FormData).get('avatar')).toBeInstanceOf(File);

    req.flush({});
  });

  it('search() envoie GET /api/users avec q et page', () => {
    service.search('ali', 2).subscribe();

    const req = httpTesting.expectOne((r) => r.url === '/api/users');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('q')).toBe('ali');
    expect(req.request.params.get('page')).toBe('2');

    req.flush({ items: [], page: 2, limit: 10, total: 0, pages: 1 });
  });

  it('publicProfile() lit GET /api/users/:id', () => {
    let name = '';
    service.publicProfile('user-1').subscribe((profile) => (name = profile.name));

    const req = httpTesting.expectOne('/api/users/user-1');
    expect(req.request.method).toBe('GET');

    req.flush({ id: 'user-1', name: 'Alice', hasAvatar: false, tracks: [] });
    expect(name).toBe('Alice');
  });

  it('deleteAccount() envoie DELETE /api/users/me avec le mot de passe', () => {
    service.deleteAccount('mon-mot-de-passe').subscribe();

    const req = httpTesting.expectOne('/api/users/me');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({ password: 'mon-mot-de-passe' });

    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('avatar() lit GET /api/users/:id/avatar en blob', () => {
    service.avatar('user-1').subscribe();

    const req = httpTesting.expectOne('/api/users/user-1/avatar');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');

    req.flush(new Blob(['image']));
  });
});