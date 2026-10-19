import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PublicUser } from '../../shared/models/public-user.model';
import { UserService } from '../../shared/services/user.service';

/** Recherche d'utilisateurs par nom (U9). */
@Component({
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './users-search-page.html',
  styleUrl: './users-search-page.css',
})
export class UsersSearchPageComponent {
  private readonly users = inject(UserService);

  readonly results = signal<PublicUser[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly searched = signal(false);
  readonly error = signal('');

  readonly form = new FormGroup({
    q: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  /** Lance une nouvelle recherche à partir de la première page. */
  submit(): void {
    if (this.form.invalid || !this.form.controls.q.value.trim()) {
      this.form.markAllAsTouched();
      return;
    }
    this.load(1);
  }

  load(page: number): void {
    const q = this.form.controls.q.value.trim();
    this.loading.set(true);
    this.error.set('');

    this.users.search(q, page).subscribe({
      next: (result) => {
        console.debug('[UsersSearchPage] Résultats reçus', result.total);
        this.results.set(result.items);
        this.page.set(result.page);
        this.pages.set(result.pages);
        this.total.set(result.total);
        this.searched.set(true);
        this.loading.set(false);
      },
      error: (error) => {
        console.error('[UsersSearchPage] Recherche impossible', error);
        this.loading.set(false);
        this.error.set('Impossible de rechercher des utilisateurs.');
      },
    });
  }
}
