import '../../../test-setup';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';

// Le vrai module Material a besoin d'un navigateur (window.addEventListener),
// absent des tests Node : on le remplace par une classe vide servant de jeton.
vi.mock('@angular/material/snack-bar', () => ({ MatSnackBar: class {} }));

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let authService: AuthService;
  let router: Router;
  // Faux MatSnackBar : on vérifie seulement que le pop-up est demandé.
  const snackBar = { open: vi.fn() };

  beforeEach(() => {
    snackBar.open.mockClear();
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    localStorage.clear();
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('ajoute Authorization lorsqu’un token existe', () => {
    authService.token.set('fake-token-abc');

    http.get('/api/tracks').subscribe();

    const req = httpTesting.expectOne('/api/tracks');
    expect(req.request.headers.has('Authorization')).toBe(true);
    expect(req.request.headers.get('Authorization')).toBe('Bearer fake-token-abc');

    req.flush([]);
  });

  it('ne met pas Authorization si aucun token n’existe', () => {
    authService.token.set(null);

    http.get('/api/tracks').subscribe();

    const req = httpTesting.expectOne('/api/tracks');
    expect(req.request.headers.has('Authorization')).toBe(false);

    req.flush([]);
  });

  it('ne déconnecte pas la session si le mot de passe actuel est refusé', () => {
    authService.token.set('fake-token-abc');
    let status = 0;

    http.put('/api/users/me/password', {}).subscribe({
      error: (error: { status: number }) => status = error.status,
    });

    const req = httpTesting.expectOne('/api/users/me/password');
    req.flush({ message: "L'ancien mot de passe est incorrect" }, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(authService.token()).toBe('fake-token-abc');
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('affiche « Session expirée », déconnecte et redirige vers /login sur un 401', () => {
    authService.token.set('fake-token-abc');

    http.get('/api/tracks').subscribe({ error: () => {} });
    httpTesting.expectOne('/api/tracks')
      .flush({ message: 'Jeton invalide ou expiré' }, { status: 401, statusText: 'Unauthorized' });

    expect(snackBar.open).toHaveBeenCalledTimes(1);
    expect(snackBar.open.mock.calls[0][0]).toBe('Session expirée');
    expect(authService.token()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it("n'affiche le pop-up qu'une fois quand plusieurs requêtes échouent en 401", () => {
    authService.token.set('fake-token-abc');

    http.get('/api/tracks').subscribe({ error: () => {} });
    http.get('/api/users/me').subscribe({ error: () => {} });
    const unauthorized = { status: 401, statusText: 'Unauthorized' };
    httpTesting.expectOne('/api/tracks').flush({}, unauthorized);
    httpTesting.expectOne('/api/users/me').flush({}, unauthorized);

    expect(snackBar.open).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('ne déconnecte pas si le mot de passe de suppression du compte est refusé (U10)', () => {
    authService.token.set('fake-token-abc');
    let status = 0;

    http.delete('/api/users/me', { body: { password: 'faux' } }).subscribe({
      error: (error: { status: number }) => (status = error.status),
    });
    httpTesting.expectOne('/api/users/me')
      .flush({ message: 'Mot de passe incorrect' }, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
    expect(authService.token()).toBe('fake-token-abc');
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
