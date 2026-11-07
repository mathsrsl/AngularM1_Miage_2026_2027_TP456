import { Page } from './page.model';
import { Track } from './track.model';

export interface SearchHighlightSegment {
  value: string;
  type: 'text' | 'hit';
}

export interface TrackHit {
  track: Track;
  score: number;
  author?: string;
  highlight: Partial<Record<'title' | 'description' | 'tags', SearchHighlightSegment[]>>;
}

export type SearchMode = 'atlas' | 'simplified' | 'recent' | 'personal';

export interface SearchPage<T> extends Page<T> {
  mode: SearchMode;
}

export interface SearchParameters {
  q: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'relevance' | 'date' | 'title';
  page?: number;
  limit?: number;
}
