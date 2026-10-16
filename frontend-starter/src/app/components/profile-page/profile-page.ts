import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../shared/services/auth.service';
import { UserService } from '../../shared/services/user.service';

// Mêmes règles que le serveur : le serveur revalide de toute façon.
const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const AVATAR_MAX_SIZE = 2 * 1024 * 1024;

@Component({
  imports: [ReactiveFormsModule],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
})
export class ProfilePageComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly users = inject(UserService);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly success = signal('');
  readonly error = signal('');

  readonly avatarUrl = signal<string | null>(null);
  readonly avatarSaving = signal(false);
  readonly avatarError = signal('');

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    bio: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(280)],
    }),
  });

  readonly passwordForm = new FormGroup({
    currentPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    newPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8)],
    }),
  });
  readonly passwordSaving = signal(false);
  readonly passwordSuccess = signal('');
  readonly passwordError = signal('');

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    // Libère la mémoire de l'image affichée.
    const url = this.avatarUrl();
    if (url) URL.revokeObjectURL(url);
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');

    this.auth.profile().subscribe({
      next: (user) => {
        this.form.setValue({ name: user.name, bio: user.bio ?? '' });
        this.loading.set(false);
        if (user.hasAvatar) this.loadAvatar(user.id);
      },
      error: (error) => {
        console.error('[ProfilePage] Chargement du profil impossible', error);
        this.loading.set(false);
        // Les 401 sont gérés par l'intercepteur (redirection vers /login).
        this.error.set('Impossible de charger le profil.');
      },
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.success.set('');
    this.error.set('');

    const { name, bio } = this.form.getRawValue();
    this.auth.update({ name, bio }).subscribe({
      next: () => {
        this.saving.set(false);
        this.success.set('Profil mis à jour avec succès.');
      },
      error: (error) => {
        console.error('[ProfilePage] Sauvegarde impossible', error);
        this.saving.set(false);
        this.error.set('Impossible de sauvegarder les modifications.');
      },
    });
  }

  changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.passwordSaving.set(true);
    this.passwordSuccess.set('');
    this.passwordError.set('');

    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.passwordSaving.set(false);
        this.passwordForm.reset();
        this.passwordSuccess.set('Mot de passe modifié avec succès.');
      },
      error: (error: { status?: number; error?: { message?: string } }) => {
        this.passwordSaving.set(false);
        this.passwordError.set(
          error.status === 401 &&
            error.error?.message === "L'ancien mot de passe est incorrect"
            ? "L'ancien mot de passe est incorrect."
            : 'Impossible de modifier le mot de passe.',
        );
      },
    });
  }

  chooseAvatar(event: Event): void {
    this.avatarError.set('');
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!AVATAR_TYPES.includes(file.type)) {
      this.avatarError.set('Format accepté : PNG, JPEG ou WebP.');
      input.value = '';
      return;
    }
    if (file.size > AVATAR_MAX_SIZE) {
      this.avatarError.set("L'image ne doit pas dépasser 2 Mo.");
      input.value = '';
      return;
    }

    this.avatarSaving.set(true);
    this.users.uploadAvatar(file).subscribe({
      next: (user) => {
        console.debug('[ProfilePage] Avatar enregistré', user.id);
        this.auth.currentUser.set(user);
        this.avatarSaving.set(false);
        input.value = '';
        this.loadAvatar(user.id);
      },
      error: (error) => {
        console.error("[ProfilePage] Envoi de l'avatar impossible", error);
        this.avatarSaving.set(false);
        input.value = '';
        this.avatarError.set(
          error.status === 413
            ? "L'image ne doit pas dépasser 2 Mo."
            : error.error?.message ?? "Impossible d'envoyer l'avatar.",
        );
      },
    });
  }

  private loadAvatar(userId: string): void {
    this.users.avatar(userId).subscribe({
      next: (blob) => {
        const previous = this.avatarUrl();
        if (previous) URL.revokeObjectURL(previous);
        this.avatarUrl.set(URL.createObjectURL(blob));
      },
      error: (error) => {
        console.error('[ProfilePage] Avatar impossible à lire', error);
        this.avatarError.set("Impossible d'afficher l'avatar.");
      },
    });
  }
}
