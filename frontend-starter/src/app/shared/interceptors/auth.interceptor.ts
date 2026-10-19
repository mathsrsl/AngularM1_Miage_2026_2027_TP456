import { inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

/**
 * Adds the bearer token to API requests and handles 401 responses:
 * shows a "Session expirée" pop-up, clears the session and redirects to /login.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const snackBar = inject(MatSnackBar);
  const token = auth.token();

  const outgoing = token
    ? request.clone({
        setHeaders: { Authorization: `Bearer ${token}` },
      })
    : request;

  return next(outgoing).pipe(
    catchError((error) => {
      // A wrong current password also returns 401, but the session is still valid.
      const isIncorrectCurrentPassword =
        request.url === '/api/users/me/password' &&
        error.status === 401 &&
        error.error?.message === "L'ancien mot de passe est incorrect";

      // auth.token() is read again here, at the time of the error (not the value
      // captured before the request). If several requests fail with 401 at the
      // same time, the first one calls logout(), which sets the token to null:
      // the following ones see no token and do nothing. The pop-up and the
      // redirection therefore happen only once.
      if (error.status === 401 && auth.token() && !isIncorrectCurrentPassword) {
        console.warn('[authInterceptor] Session expirée, retour à /login');
        auth.logout();
        snackBar.open('Session expirée', 'OK', { duration: 5000 });
        void router.navigateByUrl('/login');
      }
      return throwError(() => error);
    }),
  );
};
