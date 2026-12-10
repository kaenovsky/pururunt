import 'server-only'
import type { ScrapedMovie, EnrichedMovie } from './types'
import { isLatin } from '@/lib/enrichment/names'

interface TmdbSearchResult {
  id: number
  original_title?: string
  overview?: string
  poster_path?: string | null
  vote_average?: number
  origin_country?: string[]
}

interface TmdbSearchResponse {
  results?: TmdbSearchResult[]
}

interface TmdbTranslation {
  iso_639_1: string
  iso_3166_1: string
  data?: { title?: string; name?: string; overview?: string }
}

interface TmdbMovieDetails {
  title?: string
  original_title?: string
  // TV (/tv/{id}) uses name/original_name/first_air_date and has no single runtime
  name?: string
  original_name?: string
  first_air_date?: string
  episode_run_time?: number[]
  number_of_episodes?: number
  type?: string
  last_episode_to_air?: { runtime?: number | null } | null
  created_by?: { id?: number; name?: string }[]
  original_language?: string
  overview?: string
  poster_path?: string | null
  vote_average?: number
  runtime?: number | null
  release_date?: string
  origin_country?: string[]
  production_countries?: { iso_3166_1?: string }[]
  genres?: { id: number; name: string }[]
  credits?: { crew?: { id?: number; job?: string; name?: string }[] }
  translations?: { translations?: TmdbTranslation[] }
}

/** Spanish variants we accept, in order of preference. */
const SPANISH_LOCALES = ['es-AR', 'es-ES', 'es-MX'] as const
export type SpanishLocale = (typeof SPANISH_LOCALES)[number]

export interface TmdbDetails {
  title: string | null
  originalTitle: string | null
  synopsis: string | null
  posterUrl: string | null
  voteAverage: string | null
  director: string | null
  /** Some director name was in another script and was replaced by an alias (or left as is) */
  directorTransliterated: boolean
  runtime: number | null
  country: string | null
  /** Origin + production countries (ISO codes), to accept co-productions as listed by the cinema */
  countries: string[]
  originalLanguage: string | null
  /** YYYY-MM-DD */
  releaseDate: string | null
  /** Genre names in Spanish */
  genres: string[]
  /**
   * Where the Spanish texts came from. null = TMDB has no Spanish version, so
   * `title` is the original-language title and `synopsis` is null.
   */
  spanish: { title: SpanishLocale | 'original' | null; synopsis: SpanishLocale | null }
}

export interface TmdbSearchCandidate {
  id: number
  title: string
  originalTitle: string | null
  year: string | null
  posterUrl: string | null
  overview: string | null
}

const posterUrl = (path: string | null | undefined) => (path ? `https://image.tmdb.org/t/p/w500${path}` : null)

function pickSpanish(translations: TmdbTranslation[], key: 'title' | 'overview') {
  for (const locale of SPANISH_LOCALES) {
    const [lang, region] = locale.split('-')
    const t = translations.find((t) => t.iso_639_1 === lang && t.iso_3166_1 === region)
    // TV translations carry `name` instead of `title`
    const value = (key === 'title' ? t?.data?.title || t?.data?.name : t?.data?.[key])?.trim()
    if (value) return { value, locale }
  }
  return null
}

export { isLatin }

/**
 * TMDB keeps person names in their original script ("蔡明亮"). For those, use a
 * Latin-script alias from the person's also_known_as ("Tsai Ming-liang").
 */
async function latinName(name: string, personId: number | undefined, apiKey: string): Promise<string> {
  if (isLatin(name) || !personId) return name
  try {
    const url = new URL(`https://api.themoviedb.org/3/person/${personId}`)
    url.searchParams.set('api_key', apiKey)
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return name
    const person = (await res.json()) as { also_known_as?: string[] }
    return person.also_known_as?.find((a) => isLatin(a)) ?? name
  } catch {
    return name
  }
}

/**
 * Runtime of a TV show as the cinemas screen it: a miniseries is shown whole
 * (episodes × episode length); anything else, one episode.
 */
function tvRuntime(data: TmdbMovieDetails): number | null {
  const episode = data.episode_run_time?.[0] || data.last_episode_to_air?.runtime || null
  if (!episode) return null
  return data.type === 'Miniseries' && data.number_of_episodes ? episode * data.number_of_episodes : episode
}

// The search endpoint doesn't return crew or runtime, so director/duration need a
// second request. Exported on its own so a manually entered TMDB ID can reuse it.
// `series` reads the id as a TV show (/tv/{id}): TMDB keeps movie and TV ids apart.
export async function fetchTmdbDetails(tmdbId: number, series = false): Promise<TmdbDetails | null> {
  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return null

  try {
    const url = new URL(`https://api.themoviedb.org/3/${series ? 'tv' : 'movie'}/${tmdbId}`)
    url.searchParams.set('api_key', apiKey)
    url.searchParams.set('language', 'es-AR')
    url.searchParams.set('append_to_response', 'credits,translations')

    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null

    const data = (await res.json()) as TmdbMovieDetails
    // A show's crew is per season; its creators are the closest thing to a director.
    const creators = series ? (data.created_by ?? []).filter((c) => c.name) : []
    const crewDirectors = creators.length ? creators : (data.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.name)
    const directors = [...new Set(await Promise.all(crewDirectors.map((c) => latinName(c.name as string, c.id, apiKey))))]
    const directorTransliterated = crewDirectors.some((c) => !isLatin(c.name as string))

    // With language=es-AR TMDB silently falls back to the original title and an
    // empty overview when there's no es-AR translation, so check the translations.
    const translations = data.translations?.translations ?? []
    const isSpanishOriginal = data.original_language === 'es'
    const spanishTitle = pickSpanish(translations, 'title')
    const spanishOverview = pickSpanish(translations, 'overview')

    return {
      title: spanishTitle?.value ?? data.title ?? data.name ?? null,
      originalTitle: data.original_title ?? data.original_name ?? null,
      synopsis: spanishOverview?.value ?? null,
      posterUrl: posterUrl(data.poster_path),
      voteAverage: data.vote_average ? String(data.vote_average) : null,
      director: directors.length > 0 ? directors.join(', ') : null,
      directorTransliterated,
      runtime: series ? tvRuntime(data) : data.runtime || null, // TMDB uses 0 for "unknown"
      country: data.origin_country?.[0] ?? null,
      countries: [...new Set([...(data.origin_country ?? []), ...(data.production_countries ?? []).map((c) => c.iso_3166_1 ?? '')].filter(Boolean))],
      originalLanguage: data.original_language || null,
      releaseDate: data.release_date || data.first_air_date || null,
      genres: (data.genres ?? []).map((g) => g.name).filter(Boolean),
      spanish: {
        title: spanishTitle?.locale ?? (isSpanishOriginal ? 'original' : null),
        synopsis: spanishOverview?.locale ?? null,
      },
    }
  } catch {
    return null
  }
}

/** Title search for the admin "Buscar en TMDB" picker. `series` searches TV shows. */
export async function searchTmdb(query: string, year?: number, series = false): Promise<TmdbSearchCandidate[]> {
  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey || !query.trim()) return []

  const url = new URL(`https://api.themoviedb.org/3/search/${series ? 'tv' : 'movie'}`)
  url.searchParams.set('api_key', apiKey)
  url.searchParams.set('query', query.trim())
  url.searchParams.set('language', 'es-AR')
  if (year) url.searchParams.set(series ? 'first_air_date_year' : 'year', String(year))

  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`TMDB respondió ${res.status}`)
  const data = (await res.json()) as {
    results?: (TmdbSearchResult & { title?: string; release_date?: string; name?: string; original_name?: string; first_air_date?: string })[]
  }

  return (data.results ?? []).slice(0, 8).map((r) => ({
    id: r.id,
    title: r.title ?? r.name ?? r.original_title ?? r.original_name ?? '',
    originalTitle: r.original_title ?? r.original_name ?? null,
    year: (r.release_date || r.first_air_date)?.slice(0, 4) || null,
    posterUrl: posterUrl(r.poster_path),
    overview: r.overview || null,
  }))
}

// Ported from the n8n mergeTMDBcaco / mergeTMDBlorca / mergeTMDBcosmos nodes,
// which were near-identical copies of the same enrichment logic.
export async function searchAndEnrich(scraped: ScrapedMovie): Promise<EnrichedMovie> {
  const base: EnrichedMovie = {
    title: scraped.title,
    rating: scraped.rating ?? null,
    duration: scraped.duration ?? null,
    synopsis: scraped.synopsis ?? null,
    posterUrl: scraped.poster ?? null,
    tmdbId: null,
    voteAverage: null,
    originalTitle: null,
    director: null,
    country: null,
  }

  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return base

  try {
    const url = new URL('https://api.themoviedb.org/3/search/movie')
    url.searchParams.set('api_key', apiKey)
    url.searchParams.set('query', scraped.title)
    url.searchParams.set('language', 'es-AR')

    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return base

    const data = (await res.json()) as TmdbSearchResponse
    const match = data.results?.[0]
    if (!match) return base

    const details = await fetchTmdbDetails(match.id)

    return {
      ...base,
      tmdbId: match.id,
      director: details?.director ?? null,
      // The cinema's own runtime wins when it has one — it reflects the actual print/cut shown.
      duration: base.duration ?? details?.runtime ?? null,
      voteAverage: match.vote_average != null ? String(match.vote_average) : null,
      originalTitle: match.original_title ?? null,
      synopsis: details?.synopsis || match.overview || base.synopsis,
      posterUrl: match.poster_path ? `https://image.tmdb.org/t/p/w500${match.poster_path}` : base.posterUrl,
      country: match.origin_country?.[0] ?? details?.country ?? null,
    }
  } catch {
    return base
  }
}
