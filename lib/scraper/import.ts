import 'server-only'
import { eq, inArray } from 'drizzle-orm'
import { db, getCinemaById, getRoomsByCinema, getScreenings, getMovies } from '@/lib/db'
import { movies, screenings } from '@/lib/schema'
import { searchAndEnrich } from './tmdb'
import { findLLMDuplicates } from './duplicate-check'
import type { ScrapedMovie } from './types'

export interface ImportPlanMovie {
  key: string
  title: string
  rating: string | null
  duration: number | null
  synopsis: string | null
  posterUrl: string | null
  tmdbId: number | null
  voteAverage: string | null
  originalTitle: string | null
  director: string | null
  country: string | null
  status: 'new' | 'existing' | 'possible_duplicate'
  matchedMovieId: number | null
  matchedMovieManualEdit: boolean
  matchedMoviePoster: string | null
  matchedMovieSynopsis: string | null
  duplicateSuggestionId: number | null
  duplicateSuggestionTitle: string | null
  duplicateSuggestionPoster: string | null
  duplicateSuggestionSynopsis: string | null
  duplicateSuggestionRating: string | null
  duplicateSuggestionSource: 'title' | 'llm' | null
}

export interface ImportPlanScreening {
  movieKey: string
  date: string
  time: string
  roomNumber: string
  roomId: number
  format: string | null
  status: 'new' | 'unchanged' | 'movie_changed'
  existingScreeningId: number | null
  previousMovieTitle: string | null
}

export interface ImportPlanOrphan {
  screeningId: number
  movieTitle: string
  date: string
  time: string
  roomNumber: string
}

export interface ImportPlan {
  cinemaId: number
  cinemaName: string
  movies: ImportPlanMovie[]
  screenings: ImportPlanScreening[]
  orphanScreenings: ImportPlanOrphan[]
  unresolvedRooms: string[]
}

export interface MovieOverride {
  title?: string
  rating?: string
  synopsis?: string
  posterUrl?: string
  director?: string
  originalTitle?: string
  country?: string
  duration?: string
  // Strings because they come straight from text inputs; an empty string clears the
  // value (e.g. TMDB auto-matched the wrong film), unlike the fields above.
  tmdbId?: string
  voteAverage?: string
  isFeatured?: boolean
}

export interface ImportDecisions {
  mergeDuplicates: Record<string, number>
  deleteOrphanIds: number[]
  movieOverrides?: Record<string, MovieOverride>
}

export interface ImportResult {
  moviesCreated: number
  moviesUpdated: number
  screeningsCreated: number
  screeningsReassigned: number
  screeningsDeleted: number
}

function normalize(title: string): string {
  return title
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    // Strip punctuation that varies between sources for the same movie, e.g. cinema
    // sites listing "PADRE, MADRE, HERMANA, HERMANO" where the DB has it without commas.
    .replace(/[.,:;!\u00a1?\u00bf'"()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = 0; i <= a.length; i++) dp[i][0] = i
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1])
    }
  }
  return dp[a.length][b.length]
}

interface MatchCandidate {
  id: number
  title: string
  poster: string | null
  overview: string | null
  rating: string | null
}

// Ranks every candidate by edit distance to the scraped title. Used both for the strict
// "possible_duplicate" cutoff (cheap, free, no network call) and — for whatever doesn't
// clear that bar — a looser shortlist handed to the LLM tie-breaker as a second opinion.
function rankMatches(normalizedKey: string, candidates: MatchCandidate[]): (MatchCandidate & { distance: number })[] {
  return candidates
    .map((c) => ({ ...c, distance: levenshtein(normalizedKey, normalize(c.title)) }))
    .sort((a, b) => a.distance - b.distance)
}

export async function buildImportPlan(cinemaId: number, scrapedMovies: ScrapedMovie[]): Promise<ImportPlan> {
  const cinema = await getCinemaById(cinemaId)
  if (!cinema) throw new Error(`Cinema ${cinemaId} not found`)

  const [rooms, allMovies, existingScreenings] = await Promise.all([
    getRoomsByCinema(cinemaId),
    getMovies(),
    getScreenings({ cinemaId, includePast: false }),
  ])

  const roomByNumber = new Map(rooms.map((r) => [r.number, r]))
  const unresolvedRooms = new Set<string>()

  const existingByKey = new Map<string, { id: number; movieTitle: string; roomNumber: string; date: string; time: string }>()
  for (const s of existingScreenings) {
    if (s.room_id == null) continue
    existingByKey.set(`${s.room_id}|${s.date}|${s.time}`, {
      id: s.id,
      movieTitle: s.title,
      roomNumber: s.room ?? '',
      date: s.date,
      time: s.time,
    })
  }
  const usedKeys = new Set<string>()

  const planMovies: ImportPlanMovie[] = []
  const planScreenings: ImportPlanScreening[] = []
  const matchCandidates: MatchCandidate[] = allMovies.map((m) => ({
    id: m.id, title: m.title, poster: m.poster, overview: m.overview, rating: m.rating,
  }))
  // Movies that are still "new" after tmdbId + strict title matching, but have at least
  // one textually-similar existing title worth a second opinion — batched into a single
  // LLM call after the loop instead of one call per movie.
  const pendingLLMChecks: { key: string; title: string; candidates: MatchCandidate[]; movie: ImportPlanMovie }[] = []

  for (const scraped of scrapedMovies) {
    const enriched = await searchAndEnrich(scraped)
    const key = normalize(enriched.title)

    // tmdbId is the most reliable signal we have — it's free (already fetched for
    // enrichment) and TMDB already resolves formatting differences like commas/word order
    // that trip up plain string comparison, as long as the movie is actually listed there.
    const tmdbMatch = enriched.tmdbId != null ? allMovies.find((m) => m.tmdb_id === enriched.tmdbId) : undefined
    const exact = tmdbMatch ?? allMovies.find((m) => normalize(m.title) === key)

    let status: ImportPlanMovie['status'] = 'new'
    let matchedMovieId: number | null = null
    let matchedMovieManualEdit = false
    let matchedMoviePoster: string | null = null
    let matchedMovieSynopsis: string | null = null
    let duplicateSuggestionId: number | null = null
    let duplicateSuggestionTitle: string | null = null
    let duplicateSuggestionPoster: string | null = null
    let duplicateSuggestionSynopsis: string | null = null
    let duplicateSuggestionRating: string | null = null
    let duplicateSuggestionSource: ImportPlanMovie['duplicateSuggestionSource'] = null
    let shortlistForLLM: MatchCandidate[] = []

    if (exact) {
      status = 'existing'
      matchedMovieId = exact.id
      matchedMovieManualEdit = !!exact.manualEdit
      matchedMoviePoster = exact.poster
      matchedMovieSynopsis = exact.overview
    } else {
      const ranked = rankMatches(key, matchCandidates)
      const strictThreshold = Math.max(2, Math.floor(key.length * 0.15))
      const best = ranked[0]

      if (best && best.distance <= strictThreshold) {
        status = 'possible_duplicate'
        duplicateSuggestionId = best.id
        duplicateSuggestionTitle = best.title
        duplicateSuggestionPoster = best.poster
        duplicateSuggestionSynopsis = best.overview
        duplicateSuggestionRating = best.rating
        duplicateSuggestionSource = 'title'
      } else {
        // Not close enough for the free/deterministic check — gather a loose shortlist
        // (under ~50% of the title different) for the LLM to weigh in on, e.g. a title
        // that reordered words or isn't punctuated the same way but isn't a near-exact
        // string match either.
        const looseThreshold = Math.max(8, Math.floor(key.length * 0.5))
        shortlistForLLM = ranked.filter((c) => c.distance <= looseThreshold).slice(0, 3)
      }
    }

    const movie: ImportPlanMovie = {
      key,
      title: enriched.title,
      rating: enriched.rating,
      duration: enriched.duration,
      synopsis: enriched.synopsis,
      posterUrl: enriched.posterUrl,
      tmdbId: enriched.tmdbId,
      voteAverage: enriched.voteAverage,
      originalTitle: enriched.originalTitle,
      director: enriched.director,
      country: enriched.country,
      status,
      matchedMovieId,
      matchedMovieManualEdit,
      matchedMoviePoster,
      matchedMovieSynopsis,
      duplicateSuggestionId,
      duplicateSuggestionTitle,
      duplicateSuggestionPoster,
      duplicateSuggestionSynopsis,
      duplicateSuggestionRating,
      duplicateSuggestionSource,
    }
    planMovies.push(movie)

    if (shortlistForLLM.length > 0) {
      pendingLLMChecks.push({ key, title: enriched.title, candidates: shortlistForLLM, movie })
    }

    for (const sc of scraped.screenings) {
      const room = roomByNumber.get(sc.room)
      if (!room) {
        unresolvedRooms.add(sc.room)
        continue
      }

      const time = sc.time.length === 5 ? `${sc.time}:00` : sc.time
      const timeHHMM = sc.time.slice(0, 5)
      const dbKey = `${room.id}|${sc.date}|${timeHHMM}`
      const existing = existingByKey.get(dbKey)

      if (existing) {
        usedKeys.add(dbKey)
        const sameMovie = normalize(existing.movieTitle) === key
        planScreenings.push({
          movieKey: key,
          date: sc.date,
          time,
          roomNumber: sc.room,
          roomId: room.id,
          format: sc.format ?? null,
          status: sameMovie ? 'unchanged' : 'movie_changed',
          existingScreeningId: existing.id,
          previousMovieTitle: sameMovie ? null : existing.movieTitle,
        })
      } else {
        planScreenings.push({
          movieKey: key,
          date: sc.date,
          time,
          roomNumber: sc.room,
          roomId: room.id,
          format: sc.format ?? null,
          status: 'new',
          existingScreeningId: null,
          previousMovieTitle: null,
        })
      }
    }
  }

  if (pendingLLMChecks.length > 0) {
    const llmResults = await findLLMDuplicates(
      pendingLLMChecks.map((p) => ({
        key: p.key,
        title: p.title,
        candidates: p.candidates.map((c) => ({ id: c.id, title: c.title })),
      }))
    )

    for (const pending of pendingLLMChecks) {
      const matchedId = llmResults[pending.key]
      if (matchedId == null) continue

      const matched = pending.candidates.find((c) => c.id === matchedId)
      if (!matched) continue

      pending.movie.status = 'possible_duplicate'
      pending.movie.duplicateSuggestionId = matched.id
      pending.movie.duplicateSuggestionTitle = matched.title
      pending.movie.duplicateSuggestionPoster = matched.poster
      pending.movie.duplicateSuggestionSynopsis = matched.overview
      pending.movie.duplicateSuggestionRating = matched.rating
      pending.movie.duplicateSuggestionSource = 'llm'
    }
  }

  const orphanScreenings: ImportPlanOrphan[] = []
  for (const [key, s] of existingByKey) {
    if (!usedKeys.has(key)) {
      orphanScreenings.push({
        screeningId: s.id,
        movieTitle: s.movieTitle,
        date: s.date,
        time: s.time,
        roomNumber: s.roomNumber,
      })
    }
  }

  return {
    cinemaId,
    cinemaName: cinema.name,
    movies: planMovies,
    screenings: planScreenings,
    orphanScreenings,
    unresolvedRooms: Array.from(unresolvedRooms),
  }
}

export async function commitImportPlan(plan: ImportPlan, decisions: ImportDecisions): Promise<ImportResult> {
  const result: ImportResult = {
    moviesCreated: 0, moviesUpdated: 0, screeningsCreated: 0, screeningsReassigned: 0, screeningsDeleted: 0,
  }

  await db.transaction(async (tx) => {
    const movieIdByKey = new Map<string, number>()

    for (const m of plan.movies) {
      const override = decisions.movieOverrides?.[m.key]
      const title = override?.title || m.title
      const rating = override?.rating ?? m.rating
      const synopsis = override?.synopsis ?? m.synopsis
      const posterUrl = override?.posterUrl ?? m.posterUrl
      const director = override?.director ?? m.director
      const originalTitle = override?.originalTitle ?? m.originalTitle
      const country = override?.country ?? m.country
      const duration = override?.duration ? parseInt(override.duration, 10) || m.duration : m.duration
      const tmdbId = override?.tmdbId !== undefined ? parseInt(override.tmdbId, 10) || null : m.tmdbId
      const voteAverage = override?.voteAverage !== undefined ? override.voteAverage.trim() || null : m.voteAverage
      const isFeatured = override?.isFeatured ?? false

      if (m.status === 'existing') {
        movieIdByKey.set(m.key, m.matchedMovieId!)

        if (!m.matchedMovieManualEdit) {
          const patch: Record<string, unknown> = {}
          if (rating != null) patch.rating = rating
          if (duration != null) patch.durationMinutes = duration
          if (synopsis != null) patch.synopsis = synopsis
          if (posterUrl != null) patch.posterUrl = posterUrl
          if (m.tmdbId != null) patch.tmdbId = m.tmdbId
          if (m.voteAverage != null) patch.voteAverage = m.voteAverage
          if (originalTitle != null) patch.originalTitle = originalTitle
          if (director != null) patch.director = director
          if (country != null) patch.country = country

          if (Object.keys(patch).length > 0) {
            patch.updatedAt = new Date()
            await tx.update(movies).set(patch).where(eq(movies.id, m.matchedMovieId!))
            result.moviesUpdated++
          }
        }
        continue
      }

      // Set for 'possible_duplicate' movies the admin confirmed, and for 'new' movies whose
      // manually entered TMDB ID turned out to match a movie already in the DB.
      const mergeTargetId = decisions.mergeDuplicates[m.key]
      if (mergeTargetId) {
        movieIdByKey.set(m.key, mergeTargetId)
        continue
      }

      const [created] = await tx.insert(movies).values({
        title,
        rating,
        durationMinutes: duration,
        synopsis,
        posterUrl,
        tmdbId,
        voteAverage,
        originalTitle,
        director,
        country,
        isFeatured,
        manualEdit: false,
      }).returning({ id: movies.id })
      movieIdByKey.set(m.key, created.id)
      result.moviesCreated++
    }

    for (const sc of plan.screenings) {
      const movieId = movieIdByKey.get(sc.movieKey)
      if (!movieId) continue

      if (sc.status === 'new') {
        await tx.insert(screenings).values({
          movieId,
          roomId: sc.roomId,
          date: sc.date,
          time: sc.time,
          projectionFormat: sc.format,
        }).onConflictDoNothing()
        result.screeningsCreated++
      } else if (sc.status === 'movie_changed' && sc.existingScreeningId) {
        await tx.update(screenings)
          .set({ movieId, updatedAt: new Date() })
          .where(eq(screenings.id, sc.existingScreeningId))
        result.screeningsReassigned++
      }
    }

    if (decisions.deleteOrphanIds.length > 0) {
      await tx.delete(screenings).where(inArray(screenings.id, decisions.deleteOrphanIds))
      result.screeningsDeleted = decisions.deleteOrphanIds.length
    }
  })

  return result
}
