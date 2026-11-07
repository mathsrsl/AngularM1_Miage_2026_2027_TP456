import { Component, DestroyRef, OnDestroy, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Track } from '../../shared/models/track.model';
import { SearchHighlightSegment, SearchMode, SearchParameters, TrackHit } from '../../shared/models/search.model';
import { SearchService } from '../../shared/services/search.service';
import { TrackService } from '../../shared/services/track.service';
import { UserService } from '../../shared/services/user.service';
import { PublicUser } from '../../shared/models/public-user.model';

@Component({
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, RouterLink],
  templateUrl: './search-page.html',
  styleUrl: './search-page.css',
})
export class SearchPageComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly search = inject(SearchService);
  private readonly tracksService = inject(TrackService);
  private readonly usersService = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private audioObjectUrl: string | null = null;

  readonly filters = new FormGroup({
    q: new FormControl('', { nonNullable: true }),
    dateFrom: new FormControl('', { nonNullable: true }),
    dateTo: new FormControl('', { nonNullable: true }),
    sort: new FormControl<'relevance' | 'date' | 'title'>('relevance', { nonNullable: true }),
  });
  readonly hits = signal<TrackHit[]>([]);
  readonly userHits = signal<PublicUser[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly total = signal(0);
  readonly mode = signal<SearchMode>('recent');
  readonly scope = signal<'public' | 'mine' | 'users'>('public');
  readonly audioUrl = signal('');
  readonly playingId = signal<string | null>(null);
  readonly audioLoadingId = signal<string | null>(null);
  readonly audioError = signal('');

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (params) => {
        const query = params.get('q') ?? '';
        const dateFrom = params.get('dateFrom') ?? '';
        const dateTo = params.get('dateTo') ?? '';
        const sort = this.validSort(params.get('sort'));
        const page = Math.max(1, Number(params.get('page')) || 1);
        const requestedScope = params.get('scope');
        const scope = requestedScope === 'mine' || requestedScope === 'users' ? requestedScope : 'public';
        this.filters.patchValue({ q: query, dateFrom, dateTo, sort }, { emitEvent: false });
        this.scope.set(scope);
        this.page.set(page);
        this.load({ q: query, dateFrom, dateTo, sort, page, limit: 10 });
      },
    });
  }

  ngOnDestroy(): void {
    this.releaseAudioUrl();
  }

  submit(): void {
    const values = this.filters.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: values.q.trim() || null,
        dateFrom: values.dateFrom || null,
        dateTo: values.dateTo || null,
        sort: values.sort === 'relevance' ? null : values.sort,
        page: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  selectScope(scope: 'public' | 'mine' | 'users'): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { scope: scope === 'public' ? null : scope, page: null },
      queryParamsHandling: 'merge',
    });
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.pages() || this.loading()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  titleSegments(hit: TrackHit): SearchHighlightSegment[] {
    return hit.highlight.title ?? [{ value: hit.track.title, type: 'text' }];
  }

  descriptionSegments(hit: TrackHit): SearchHighlightSegment[] {
    return hit.highlight.description ?? [{ value: hit.track.description, type: 'text' }];
  }

  play(track: Track): void {
    if (this.playingId() === track.id) return;
    this.releaseAudioUrl();
    this.audioError.set('');
    this.audioLoadingId.set(track.id);
    this.tracksService.audio(track.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        this.audioObjectUrl = URL.createObjectURL(blob);
        this.audioUrl.set(this.audioObjectUrl);
        this.playingId.set(track.id);
        this.audioLoadingId.set(null);
      },
      error: (error: unknown) => {
        console.error('[SearchPage] Impossible de charger la piste', error);
        this.audioError.set('Impossible de lire ce morceau.');
        this.audioLoadingId.set(null);
      },
    });
  }

  stopAudio(): void {
    this.releaseAudioUrl();
    this.playingId.set(null);
  }

  private load(parameters: SearchParameters): void {
    this.loading.set(true);
    this.error.set('');
    const error = (cause: unknown) => {
      console.error('[SearchPage] Recherche impossible', cause);
      this.error.set('La recherche est momentanément indisponible.');
      this.hits.set([]);
      this.userHits.set([]);
      this.loading.set(false);
    };

    if (this.scope() === 'users') {
      this.usersService.search(parameters.q, parameters.page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.userHits.set(result.items);
          this.finishLoad(result.page, result.pages, result.total, 'personal');
        },
        error,
      });
      return;
    }

    if (this.scope() === 'mine') {
      this.userHits.set([]);
      this.search.mine(parameters).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.hits.set(result.items.map((track) => ({ track, score: 0, highlight: {} })));
          this.finishLoad(result.page, result.pages, result.total, result.mode);
        },
        error,
      });
      return;
    }

    this.search.search(parameters).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.userHits.set([]);
        this.hits.set(result.items);
        this.finishLoad(result.page, result.pages, result.total, result.mode);
      },
      error,
    });
  }

  private finishLoad(page: number, pages: number, total: number, mode: SearchMode): void {
    this.page.set(page);
    this.pages.set(pages);
    this.total.set(total);
    this.mode.set(mode);
    this.loading.set(false);
  }

  private validSort(value: string | null): 'relevance' | 'date' | 'title' {
    return value === 'date' || value === 'title' ? value : 'relevance';
  }

  private releaseAudioUrl(): void {
    if (this.audioObjectUrl) URL.revokeObjectURL(this.audioObjectUrl);
    this.audioObjectUrl = null;
    this.audioUrl.set('');
    this.playingId.set(null);
  }
}
