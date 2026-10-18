/** Audio track metadata returned by the API. */
export interface Track {
  id: string;
  title: string;
  description: string;
  tags: string[];
  visibility: 'private' | 'public';
  duration: number | null;
  hasCover: boolean;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** Fields sent by the enriched multipart track upload. */
export interface TrackUpload {
  audio: File;
  title: string;
  description: string;
  tags: string[];
  visibility: 'private' | 'public';
  duration: number | null;
  cover: File | null;
}
