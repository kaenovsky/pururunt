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

  rhythm: {
    /** screenings per month, index 0 = January */
    monthly: number[]
    busiestDay: { date: string; screenings: number }
    topHour: { hour: number; screenings: number }
  }

  directors: { name: string; films: string[]; photo?: string | null }[]

  // Enrichment-dependent sections. Each is null when the DB doesn't have
  // enough coverage yet (see COVERAGE_THRESHOLD in the generator script).
  countries: WrapCount[] | null
  languages: WrapCount[] | null
  genres: WrapCount[] | null
  /** Decades before the current one (which is reported apart, it dwarfs the rest) */
  decades: {
    decades: WrapCount[]
    currentDecade: WrapCount
    oldest: WrapFilm & { year: number }
    /** The next oldest films after `oldest` */
    veterans?: (WrapFilm & { year: number })[]
  } | null
  /** Films at least 25 years old, most screened first */
  classics: { total: number; top: (WrapFilm & { year: number })[] } | null

  coverage: {
    country: number
    language: number
    genres: number
    releaseYear: number
  }
}
