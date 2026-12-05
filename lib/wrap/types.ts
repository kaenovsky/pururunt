// Shape of the frozen wrap snapshot produced by `npm run wrap:generate`.
// The JSON lives in lib/wrap/data/<year>.json and is imported statically by /wrap.

export interface WrapFilm {
  id: number
  title: string
  poster: string | null
  director: string | null
  durationMinutes: number | null
  screenings: number
  cinemas: string[]
}

export interface WrapCount {
  name: string
  count: number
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

  filmOfYear: WrapFilm
  top: WrapFilm[]
  longest: WrapFilm | null

  cinemas: { name: string; screenings: number; films: number }[]

  rhythm: {
    /** screenings per month, index 0 = January */
    monthly: number[]
    busiestDay: { date: string; screenings: number }
    topHour: { hour: number; screenings: number }
  }

  directors: { name: string; films: string[] }[]

  // Enrichment-dependent sections. Each is null when the DB doesn't have
  // enough coverage yet (see COVERAGE_THRESHOLD in the generator script).
  countries: WrapCount[] | null
  languages: WrapCount[] | null
  genres: WrapCount[] | null
  decades: { decades: WrapCount[]; oldest: WrapFilm & { year: number } } | null

  coverage: {
    country: number
    language: number
    genres: number
    releaseYear: number
  }
}
