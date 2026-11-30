import '../../../test-setup';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../shared/services/auth.service';
import { UserService } from '../../shared/services/user.service';
import { User } from '../../shared/models/user.model';
import { ProfilePageComponent } from './profile-page';

describe('ProfilePageComponent', () => {
  let component: ProfilePageComponent;
  let auth: {
    currentUser: ReturnType<typeof signal<User | null>>;
    profile: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    changePassword: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let users: {
    deleteAccount: ReturnType<typeof vi.fn>;
    uploadAvatar: ReturnType<typeof vi.fn>;
    avatar: ReturnType<typeof vi.fn>;
  };
  let router: { navigateByUrl: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    auth = {
      currentUser: signal<User | null>(null),
      profile: vi.fn(() => of({ id: 'u1', name: 'Alice', email: 'alice@example.com', bio: '', hasAvatar: false, createdAt: '2026-01-01' })),
      update: vi.fn(() => of({})),
      changePassword: vi.fn(() => of(void 0)),
      logout: vi.fn(),
    };
    users = {
      deleteAccount: vi.fn(() => of(void 0)),
      uploadAvatar: vi.fn(() => of({ id: 'u1', name: 'Alice', email: 'alice@example.com', bio: '', hasAvatar: true, createdAt: '2026-01-01' })),
      avatar: vi.fn(() => of(new Blob(['avatar'], { type: 'image/png' }))),
    };
    router = { navigateByUrl: vi.fn(() => Promise.resolve(true)) };
    snackBar = { open: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: UserService, useValue: users },
        { provide: Router, useValue: router },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ProfilePageComponent());
  });

  afterEach(() => TestBed.resetTestingModule());

  it('valide le nouveau mot de passe à 8 caractères et bloque un formulaire incomplet', () => {
    component.passwordForm.controls.newPassword.setValue('court');
    expect(component.passwordForm.invalid).toBe(true);

    component.changePassword();
    expect(component.passwordForm.controls.currentPassword.touched).toBe(true);
    expect(auth.changePassword).not.toHaveBeenCalled();
  });

  it('change le mot de passe et réinitialise le formulaire en cas de succès', () => {
    component.passwordForm.setValue({ currentPassword: 'ancien-mot-de-passe', newPassword: 'nouveau-mot-de-passe' });

    component.changePassword();

    expect(auth.changePassword).toHaveBeenCalledWith('ancien-mot-de-passe', 'nouveau-mot-de-passe');
    expect(component.passwordSuccess()).toContain('modifié avec succès');
    expect(component.passwordForm.getRawValue()).toEqual({ currentPassword: '', newPassword: '' });
  });

  it('affiche le refus du serveur si l’ancien mot de passe est faux', () => {
    auth.changePassword.mockReturnValue(throwError(() => ({
      status: 401,
      error: { message: "L'ancien mot de passe est incorrect" },
    })));
    component.passwordForm.setValue({ currentPassword: 'mauvais', newPassword: 'nouveau-mot-de-passe' });

    component.changePassword();

    expect(component.passwordError()).toBe("L'ancien mot de passe est incorrect.");
  });

  it('valide et enregistre le nom et la biographie du profil', () => {
    component.form.controls.name.setValue('');
    component.save();
    expect(auth.update).not.toHaveBeenCalled();
    expect(component.form.controls.name.touched).toBe(true);

    component.form.setValue({ name: 'Alice', bio: 'Une courte biographie' });
    component.save();
    expect(auth.update).toHaveBeenCalledWith({ name: 'Alice', bio: 'Une courte biographie' });
    expect(component.success()).toContain('Profil mis à jour');
  });

  it('demande le mot de passe avant d’ouvrir la confirmation de suppression', () => {
    component.askDeleteAccount();
    expect(component.deleteConfirm()).toBe(false);
    expect(users.deleteAccount).not.toHaveBeenCalled();

    component.deleteForm.controls.password.setValue('mon-mot-de-passe');
    component.askDeleteAccount();
    expect(component.deleteConfirm()).toBe(true);
  });

  it('supprime le compte après confirmation, déconnecte et revient au login', () => {
    component.deleteForm.controls.password.setValue('mon-mot-de-passe');
    component.askDeleteAccount();
    component.confirmDeleteAccount();

    expect(users.deleteAccount).toHaveBeenCalledWith('mon-mot-de-passe');
    expect(auth.logout).toHaveBeenCalledOnce();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
    expect(snackBar.open).toHaveBeenCalled();
    expect(component.deleteConfirm()).toBe(false);
  });

  it('refuse un avatar qui n’est pas une image autorisée', () => {
    const input = { files: [new File(['document'], 'document.pdf', { type: 'application/pdf' })], value: 'document.pdf' };

    component.chooseAvatar({ target: input } as unknown as Event);

    expect(component.avatarError()).toContain('PNG, JPEG ou WebP');
    expect(input.value).toBe('');
    expect(users.uploadAvatar).not.toHaveBeenCalled();
  });
});
