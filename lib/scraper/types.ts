export interface ScrapedScreening {
  date: string;   // YYYY-MM-DD
  time: string;    // HH:MM or HH:MM:SS
  /** Room number as the source gives it ("1", "2"); null when the source never says (→ the cinema's "General" room) */
  room: string | null;
  format?: string | null;
}

export interface ScrapedMovie {
  title: string;
  rating?: string | null;
  duration?: number | null;
  synopsis?: string | null;
  poster?: string | null;
  screenings: ScrapedScreening[];
}

export interface EnrichedMovie {
  title: string;
  rating: string | null;
  duration: number | null;
  synopsis: string | null;
  posterUrl: string | null;
  tmdbId: number | null;
  voteAverage: string | null;
  originalTitle: string | null;
  director: string | null;
  country: string | null;
}
