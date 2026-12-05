import 'server-only'
import type { ScrapedMovie, EnrichedMovie } from './types'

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

interface TmdbMovieDetails {
  title?: string
  original_title?: string
  overview?: string
  poster_path?: string | null
  vote_average?: number
  runtime?: number | null
  origin_country?: string[]
  credits?: { crew?: { job?: string; name?: string }[] }
}

export interface TmdbDetails {
  title: string | null
  originalTitle: string | null
  synopsis: string | null
  posterUrl: string | null
  voteAverage: string | null
  director: string | null
  runtime: number | null
  country: string | null
}

// The search endpoint doesn't return crew or runtime, so director/duration need a
// second request. Exported on its own so a manually entered TMDB ID can reuse it.
export async function fetchTmdbDetails(tmdbId: number): Promise<TmdbDetails | null> {
  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return null

  try {
    const url = new URL(`https://api.themoviedb.org/3/movie/${tmdbId}`)
    url.searchParams.set('api_key', apiKey)
    url.searchParams.set('language', 'es-AR')
    url.searchParams.set('append_to_response', 'credits')

    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null

    const data = (await res.json()) as TmdbMovieDetails
    const directors = [...new Set(
      (data.credits?.crew ?? []).filter((c) => c.job === 'Director' && c.name).map((c) => c.name as string)
    )]

    return {
      title: data.title || null,
      originalTitle: data.original_title ?? null,
      synopsis: data.overview || null,
      posterUrl: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : null,
      voteAverage: data.vote_average ? String(data.vote_average) : null,
      director: directors.length > 0 ? directors.join(', ') : null,
      runtime: data.runtime || null, // TMDB uses 0 for "unknown"
      country: data.origin_country?.[0] ?? null,
    }
  } catch {
    return null
  }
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
      synopsis: match.overview || base.synopsis,
      posterUrl: match.poster_path ? `https://image.tmdb.org/t/p/w500${match.poster_path}` : base.posterUrl,
      country: match.origin_country?.[0] ?? details?.country ?? null,
    }
  } catch {
    return base
  }
}
