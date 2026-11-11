import { Component, DestroyRef, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { SearchService } from '../../shared/services/search.service';
import { SearchParameters, TrackHit } from '../../shared/models/search.model';
import { UserService } from '../../shared/services/user.service';
import { PublicUser } from '../../shared/models/public-user.model';
import { Track } from '../../shared/models/track.model';
import { PlayerBarComponent } from '../player-bar/player-bar';

@Component({
  selector: 'app-root',
  imports: [ReactiveFormsModule, RouterLink, RouterOutlet, PlayerBarComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly search = inject(SearchService);
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly suggestions = signal<TrackHit[]>([]);
  readonly personalSuggestions = signal<Track[]>([]);
  readonly userSuggestions = signal<PublicUser[]>([]);
  readonly trackSuggestionTotal = signal(0);
  readonly personalSuggestionTotal = signal(0);
  readonly userSuggestionTotal = signal(0);
  readonly suggestionQuery = signal('');
  readonly suggestionsReady = signal(false);
  readonly trackSuggestionsFailed = signal(false);
  readonly personalSuggestionsFailed = signal(false);
  readonly userSuggestionsFailed = signal(false);

  constructor() {
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (event) => {
        const url = new URL(event.urlAfterRedirects, 'http://localhost');
        if (url.pathname === '/search') {
          this.searchControl.setValue(url.searchParams.get('q') ?? '', { emitEvent: false });
        }
      },
    });

    this.searchControl.valueChanges.pipe(
      map((value) => value.trim()),
      distinctUntilChanged(),
      // Fermer immédiatement les anciens résultats pendant le debounce et les
      // requêtes réseau afin de ne jamais afficher une catégorie obsolète.
      map((query) => {
        this.suggestionQuery.set(query);
        this.suggestionsReady.set(false);
        this.suggestions.set([]);
        this.personalSuggestions.set([]);
        this.userSuggestions.set([]);
        this.trackSuggestionTotal.set(0);
        this.personalSuggestionTotal.set(0);
        this.userSuggestionTotal.set(0);
        this.trackSuggestionsFailed.set(false);
        this.personalSuggestionsFailed.set(false);
        this.userSuggestionsFailed.set(false);
        return query;
      }),
      debounceTime(300),
      switchMap((value) => {
        if (value.length < 2 || !this.auth.token()) return of(null);
        const parameters: SearchParameters = { q: value, page: 1, limit: 5 };
        return forkJoin({
          tracks: this.search.search(parameters).pipe(catchError((error: unknown) => {
            console.error('[App] Suggestions de pistes indisponibles', error);
            this.trackSuggestionsFailed.set(true);
            return of({ items: [] as TrackHit[], total: 0, page: 1, limit: 5, pages: 1, mode: 'atlas' as const });
          })),
          mine: this.search.mine(parameters).pipe(catchError((error: unknown) => {
            console.error('[App] Suggestions personnelles indisponibles', error);
            this.personalSuggestionsFailed.set(true);
            return of({ items: [] as Track[], total: 0, page: 1, limit: 5, pages: 1, mode: 'personal' as const });
          })),
          users: this.users.search(value, 1).pipe(map((result) => ({ ...result, items: result.items.slice(0, 5) })), catchError((error: unknown) => {
            console.error('[App] Suggestions d’utilisateurs indisponibles', error);
            this.userSuggestionsFailed.set(true);
            return of({ items: [] as PublicUser[], total: 0, page: 1, limit: 5, pages: 1 });
          })),
        }).pipe(map((results) => ({ query: value, ...results })));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (results) => {
        if (!results || results.query !== this.suggestionQuery()) return;
        this.suggestions.set(results.tracks.items);
        this.trackSuggestionTotal.set(results.tracks.total);
        this.personalSuggestions.set(results.mine.items);
        this.personalSuggestionTotal.set(results.mine.total);
        this.userSuggestions.set(results.users.items);
        this.userSuggestionTotal.set(results.users.total);
        this.suggestionsReady.set(true);
      },
    });
  }

  submitSearch(query = this.searchControl.value, chooseOverflowScope = false): void {
    this.suggestionsReady.set(false);
    const q = query.trim();
    this.searchControl.setValue(q, { emitEvent: false });
    const overflowScopes = [
      this.trackSuggestionTotal() > 5 ? 'public' : null,
      this.personalSuggestionTotal() > 5 ? 'mine' : null,
      this.userSuggestionTotal() > 5 ? 'users' : null,
    ].filter((scope): scope is 'public' | 'mine' | 'users' => scope !== null);
    const scope = chooseOverflowScope && overflowScopes.length === 1 && overflowScopes[0] !== 'public'
      ? overflowScopes[0]
      : null;
    void this.router.navigate(['/search'], { queryParams: { q: q || null, scope } });
  }

  onSearchSubmit(event: Event): void {
    event.preventDefault();
    this.submitSearch(this.searchControl.value, true);
  }

  showMoreMine(): void {
    const q = this.searchControl.value.trim();
    this.suggestionsReady.set(false);
    void this.router.navigate(['/search'], { queryParams: { q, scope: 'mine' } });
  }

  showMoreUsers(): void {
    const q = this.searchControl.value.trim();
    this.suggestionsReady.set(false);
    void this.router.navigate(['/search'], { queryParams: { q, scope: 'users' } });
  }

  closeSuggestions(): void {
    this.suggestionsReady.set(false);
  }

  chooseSuggestion(suggestion: TrackHit): void {
    this.submitSearch(suggestion.track.title);
  }

  choosePersonalSuggestion(track: Track): void {
    this.suggestionsReady.set(false);
    const q = track.title;
    this.searchControl.setValue(q, { emitEvent: false });
    void this.router.navigate(['/search'], { queryParams: { q, scope: 'mine' } });
  }

  openUser(user: PublicUser): void {
    this.suggestionsReady.set(false);
    void this.router.navigate(['/users', user.id]);
  }

  logout(): void {
    this.suggestionsReady.set(false);
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
