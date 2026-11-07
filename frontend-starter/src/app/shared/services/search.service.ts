import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SearchPage, SearchParameters, TrackHit } from '../models/search.model';
import { Track } from '../models/track.model';

@Injectable({ providedIn: 'root' })
export class SearchService {
  private readonly http = inject(HttpClient);

  search(parameters: SearchParameters) {
    return this.http.get<SearchPage<TrackHit>>('/api/search', { params: this.params(parameters) });
  }

  mine(parameters: SearchParameters) {
    return this.http.get<SearchPage<Track>>('/api/tracks/mine/search', {
      params: this.params(parameters),
    });
  }

  private params(parameters: SearchParameters) {
    const params: Record<string, string | number> = {
      page: parameters.page ?? 1,
      limit: parameters.limit ?? 10,
    };
    if (parameters.q) params['q'] = parameters.q;
    if (parameters.dateFrom) params['dateFrom'] = parameters.dateFrom;
    if (parameters.dateTo) params['dateTo'] = parameters.dateTo;
    if (parameters.sort) params['sort'] = parameters.sort;
    return params;
  }
}
