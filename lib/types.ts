export interface Screening {
  id: number;
  movie_id: number;
  title: string;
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
  /** Festival, cycle or special screening (no TMDB/Letterboxd) */
  is_event: boolean;
  /** TV show screened as a film: tmdb_id is a TMDB TV id, no Letterboxd */
  is_series: boolean;
}

export interface ArchivedMovie extends Movie {
  firstScreeningDate: string;
  cinemas: string[];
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
