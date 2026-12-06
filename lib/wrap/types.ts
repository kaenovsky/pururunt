// Shape of the frozen wrap snapshot produced by `npm run wrap:generate`.
// The JSON lives in lib/wrap/data/<year>.json and is imported statically by /wrap.

export interface WrapFilm {
  id: number
  title: string
  poster: string | null
  director: string | null
  durationMinutes: number | null
  /** Up to two TMDB genres */
  genres?: string[]
  screenings: number
  cinemas: string[]
}

export interface WrapCount {
  name: string
  count: number
  /** ISO country code, for the flag (countries only) */
  code?: string
  /** ISO codes of the countries behind the films, most films first (languages only) */
  codes?: string[]
}

export interface WrapData {
  year: number
  generatedAt: string
  range: { from: string; to: string }

  totals: {
    films: number
    screenings: number
    cinemas: number
    minutes: number
    /** screenings without a known duration, excluded from `minutes` */
    screeningsWithoutDuration: number
  }

  filmOfYear: WrapFilm & {
    /** Picked by hand (EDITORIAL in the generator) rather than by screenings */
    editorial?: boolean
    directorPhoto?: string | null
  }
  top: WrapFilm[]
  longest: WrapFilm | null

  cinemas: { name: string; screenings: number; films: number }[]
  /** Each cinema's film with most screenings there, plus how many films all of them showed.
   *  (Not "exclusives": gaps in the scraped data make "only here" claims unreliable.) */
  favorites: {
    cinemas: { name: string; film: WrapFilm; screeningsHere: number }[]
    inAll: number
  }

  rhythm: {
    /** screenings per month, index 0 = January */
    monthly: number[]
    busiestDay: { date: string; screenings: number }
    topHour: { hour: number; screenings: number }
  }

  directors: { name: string; films: string[]; photo?: string | null }[]

  // Enrichment-dependent sections. Each is null when the DB doesn't have
  // enough coverage yet (see COVERAGE_THRESHOLD in the generator script).
  /** Argentina apart, then every foreign country, most films first */
  countries: {
    home: WrapCount
    foreignFilms: number
    foreignCountries: number
    top: WrapCount[]
  } | null
  languages: WrapCount[] | null
  genres: WrapCount[] | null
  /** Decades before the current one (which is reported apart, it dwarfs the rest) */
  decades: {
    decades: WrapCount[]
    currentDecade: WrapCount
    /** New releases (released in the last few years) vs films OLDER_AGE+ years old */
    contrast: { recent: number; recentFrom: number; older: number; olderAge: number }
    oldest: WrapFilm & { year: number; originalTitle?: string | null; country?: string | null; synopsis?: string | null }
  } | null
  /** Films released from `from` to `to` (both included), most screened first */
  classics: { total: number; from: number; to: number; top: (WrapFilm & { year: number })[] } | null
  /** Hand-picked remakes (EDITORIAL in the generator), most screened first, with their original */
  remakes: {
    film: WrapFilm & { year: number | null }
    original: { title: string; year: number | null; director: string | null; country: string | null; poster: string | null }
  }[] | null
  /** From TMDB keywords: films based on books and on true stories */
  adaptations: { books: number; trueStories: number; top: WrapFilm[] } | null

  coverage: {
    country: number
    language: number
    genres: number
    releaseYear: number
  }
}
