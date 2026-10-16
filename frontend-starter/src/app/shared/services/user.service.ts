import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { User } from '../models/user.model';

/** Gère l'avatar : envoi de l'image et lecture authentifiée. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);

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