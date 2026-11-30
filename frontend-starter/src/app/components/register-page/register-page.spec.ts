import '../../../test-setup';
import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { Router } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { RegisterPageComponent } from './register-page';

describe('RegisterPageComponent', () => {
  let component: RegisterPageComponent;
  let auth: { register: ReturnType<typeof vi.fn> };
  let router: { navigateByUrl: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    auth = { register: vi.fn(() => of({})) };
    router = { navigateByUrl: vi.fn(() => Promise.resolve(true)) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
      ],
    });
    component = TestBed.runInInjectionContext(() => new RegisterPageComponent());
  });

  afterEach(() => TestBed.resetTestingModule());

  it('valide le nom, l’adresse e-mail et le mot de passe avant l’envoi', () => {
    component.submit();

    expect(component.form.controls.name.touched).toBe(true);
    expect(component.form.controls.email.touched).toBe(true);
    expect(component.form.controls.password.touched).toBe(true);
    expect(auth.register).not.toHaveBeenCalled();

    component.form.setValue({ name: 'Alice', email: 'pas-un-email', password: 'court' });
    expect(component.form.invalid).toBe(true);
  });

  it('inscrit l’utilisateur puis ouvre sa bibliothèque', () => {
    component.form.setValue({ name: 'Alice', email: 'alice@example.com', password: 'mot-de-passe' });

    component.submit();

    expect(auth.register).toHaveBeenCalledWith('Alice', 'alice@example.com', 'mot-de-passe');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/tracks');
    expect(component.loading()).toBe(false);
  });

  it('affiche le message de conflit renvoyé pour une adresse déjà utilisée', () => {
    auth.register.mockReturnValue(throwError(() => ({ error: { message: 'Email déjà utilisé' } })));
    component.form.setValue({ name: 'Alice', email: 'alice@example.com', password: 'mot-de-passe' });

    component.submit();

    expect(component.error()).toBe('Email déjà utilisé');
    expect(component.loading()).toBe(false);
  });
});
