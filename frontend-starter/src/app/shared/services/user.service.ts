import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { User } from '../models/user.model';
import { Page } from '../models/page.model';
import { PublicUser } from '../models/public-user.model';
import { PublicProfile } from '../models/public-profile.model';

/** Gère l'avatar, la recherche d'utilisateurs et les profils publics. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);

  /** Recherche des utilisateurs par nom (U9), 10 résultats par page. */
  search(q: string, page = 1) {
    return this.http.get<Page<PublicUser>>('/api/users', {
      params: { q, page },
    });
  }

  /** U10 : supprime le compte connecté après confirmation du mot de passe. */
  deleteAccount(password: string) {
    return this.http.delete<void>('/api/users/me', { body: { password } });
  }

  /** Lit le profil public d'un utilisateur et ses pistes publiques (U8). */
  publicProfile(userId: string) {
    return this.http.get<PublicProfile>(`/api/users/${userId}`);
  }

  /** Envoie l'image dans le champ multipart "avatar". */
  uploadAvatar(file: File) {
    const body = new FormData();
    body.append('avatar', file);
    return this.http.put<User>('/api/users/me/avatar', body);
  }

  /** Lit l'avatar en blob : une balise <img> seule n'enverrait pas le JWT. */
  avatar(userId: string) {
    return this.http.get(`/api/users/${userId}/avatar`, {
      responseType: 'blob',
    });
  }
}