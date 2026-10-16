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

  it('avatar() lit GET /api/users/:id/avatar en blob', () => {
    service.avatar('user-1').subscribe();

    const req = httpTesting.expectOne('/api/users/user-1/avatar');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');

    req.flush(new Blob(['image']));
  });
});