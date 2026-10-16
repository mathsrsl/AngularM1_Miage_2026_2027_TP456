import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { AuthResponse } from '../models/auth-response.model';
import { User } from '../models/user.model';

/** Handles authentication and the current user's profile. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  readonly currentUser = signal<User | null>(null);
  readonly token = signal<string | null>(this.savedToken());

  /** Returns the stored token only if it has not expired yet. */
  private savedToken(): string | null {
    const token = localStorage.getItem('gpc_token');
    if (!token) return null;

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.exp * 1000 < Date.now()) {
        localStorage.removeItem('gpc_token');
        return null;
      }
    } catch {
      localStorage.removeItem('gpc_token');
      return null;
    }

    return token;
  }

  login(email: string, password: string) {
    return this.http
      .post<AuthResponse>('/api/auth/login', { email, password })
      .pipe(tap((response) => this.storeAuthentication(response)));
  }

  register(name: string, email: string, password: string) {
    return this.http
      .post<AuthResponse>('/api/auth/register', { name, email, password })
      .pipe(tap((response) => this.storeAuthentication(response)));
  }

  profile() {
    return this.http
      .get<User>('/api/users/me')
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  /** Modifie le nom et/ou la biographie de l'utilisateur connecté. */
  update(changes: { name?: string; bio?: string }) {
    return this.http
      .put<User>('/api/users/me', changes)
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.http.put<void>('/api/users/me/password', {
      currentPassword,
      newPassword,
    });
  }

  logout(): void {
    localStorage.removeItem('gpc_token');
    this.token.set(null);
    this.currentUser.set(null);
  }

  private storeAuthentication(response: AuthResponse): void {
    localStorage.setItem('gpc_token', response.token);
    this.token.set(response.token);
    this.currentUser.set(response.user);
  }
}
