export interface Screening {
  id: number;
  movie_id: number;
  title: string;
  original_title: string | null;
  poster: string | null;
  overview: string | null;
  rating: string | null;
  duration: number | null;
  vote_average: string | null;
  tmdb_id: number | null;
  cinema: string;
  cinema_id: number;
  room: string | null;
  room_id: number | null;
  date: string;
  time: string;
  format: string | null;
  director: string | null;
  country: string | null;
  /** Festival, cycle or special screening (no TMDB/Letterboxd) */
  is_event: boolean;
  /** TV show screened as a film: tmdb_id is a TMDB TV id, no Letterboxd */
  is_series: boolean;
}

export interface Movie {
  id: number;
  title: string;
  original_title: string | null;
  poster: string | null;
  overview: string | null;
  rating: string | null;
  duration: number | null;
  vote_average: string | null;
  tmdb_id: number | null;
  director: string | null;
  country: string | null;
  isFeatured: boolean | null;
  manualEdit: boolean | null;
  genres: string[] | null;
  /** Festival, cycle or special screening (no TMDB/Letterboxd) */
  is_event: boolean;
  /** TV show screened as a film: tmdb_id is a TMDB TV id, no Letterboxd */
  is_series: boolean;
}

export interface ArchivedMovie extends Movie {
  firstScreeningDate: string;
  lastScreeningDate: string;
  cinemas: string[];
  year: number | null;
  /** Screenings from today on */
  upcoming: number;
}

/** Archive filters (all optional, combined with AND). */
export interface ArchiveFilters {
  cinema?: string;
  era?: ArchiveEra;
  /** ISO 3166-1 alpha-2 */
  country?: string;
  genre?: string;
}

export type ArchiveEra = 'recent' | '2000s' | 'classic';

/** Options for the archive filters, with how many films each has. */
export interface ArchiveFacets {
  total: number;
  directors: number;
  /** YYYY-MM-DD of the first screening in the archive */
  since: string | null;
  cinemas: { value: string; count: number }[];
  eras: { value: ArchiveEra; count: number }[];
  countries: { value: string; count: number }[];
  genres: { value: string; count: number }[];
}

/** A month of the /films archive (by each film's first screening). */
export interface ArchiveMonth {
  /** "YYYY-MM" */
  month: string;
  count: number;
}

export interface Cinema {
  id: number;
  name: string;
  address: string | null;
  websiteUrl: string | null;
  active: boolean | null;
}

export interface Room {
  id: number;
  cinemaId: number | null;
  number: string | null;
}

export interface CinemaWithRooms extends Cinema {
  rooms: Room[];
}

/** Extra per-film data for the cartelera (badges, featured strip). */
export interface FilmFacts {
  /** YYYY-MM-DD of its first screening ever */
  firstDate: string;
  year: number | null;
  featured: boolean;
}
