import 'server-only'
import { db, AR_TODAY } from './db'
import { movies, screenings, cinemas, rooms, movieChanges } from './schema'
import { eq, and, inArray, sql, desc, asc, ilike, type SQL } from 'drizzle-orm'

// --- FILMS ---

export interface CreateMovieInput {
  title: string
  posterUrl?: string | null
  synopsis?: string | null
  rating?: string | null
  durationMinutes?: number | null
  voteAverage?: string | null
  tmdbId?: number | null
  director?: string | null
  country?: string | null
  isFeatured?: boolean
  isEvent?: boolean
  isSeries?: boolean
  manualEdit?: boolean
  originalTitle?: string | null
  originalLanguage?: string | null
  releaseDate?: string | null
  genres?: string[] | null
  tmdbSyncedAt?: Date | null
}

export type AdminFilm = typeof movies.$inferSelect

/** The db itself or a transaction handle. */
export type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function getAdminFilmById(id: number): Promise<AdminFilm | null> {
  const [row] = await db.select().from(movies).where(eq(movies.id, id)).limit(1)
  return row ?? null
}

export async function createMovie(data: CreateMovieInput) {
  const result = await db.insert(movies).values(data).returning()
  return result[0]
}

export async function updateMovie(id: number, data: Partial<CreateMovieInput>) {
  const result = await db.update(movies).set({ ...data, updatedAt: new Date() }).where(eq(movies.id, id)).returning()
  return result[0] ?? null
}

// --- FILM CHANGE LOG ---

const AUDITED_FIELDS = [
  'title', 'originalTitle', 'posterUrl', 'synopsis', 'rating', 'durationMinutes', 'voteAverage',
  'tmdbId', 'director', 'country', 'isFeatured', 'isEvent', 'isSeries', 'originalLanguage', 'releaseDate', 'genres',
] as const satisfies readonly (keyof AdminFilm)[]

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * Coerces a value read back from a jsonb column (movie_changes.old_value/new_value)
 * to the movies column's type. Needed because Drizzle JSON.parses jsonb strings a
 * second time: "8.0" comes back as 8, "1917" as 1917.
 */
export function coerceFieldValue(field: string, v: unknown): unknown {
  if (v == null) return null
  switch (field) {
    case 'durationMinutes':
    case 'tmdbId':
      return v !== '' && Number.isFinite(Number(v)) ? Number(v) : null
    case 'isFeatured':
    case 'isEvent':
    case 'isSeries':
      return v === true || v === 'true'
    case 'genres':
      return Array.isArray(v) ? v.map(String) : String(v).split(',').map((g) => g.trim()).filter(Boolean)
    default:
      return String(v)
  }
}

/** Type-aware equality between a movies column value and a logged jsonb value. */
export function sameFieldValue(field: string, a: unknown, b: unknown) {
  const ca = coerceFieldValue(field, a)
  const cb = coerceFieldValue(field, b)
  if (field === 'voteAverage' && ca != null && cb != null) return Number(ca) === Number(cb)
  return same(ca, cb)
}

/** Records every audited field that differs between `before` and `after` in movie_changes. */
export async function recordMovieChanges(
  before: AdminFilm,
  after: AdminFilm,
  source: 'manual' | 'tmdb_run' | 'merge' | 'revert',
  runId?: number,
  exec: DbExecutor = db,
) {
  const rows = AUDITED_FIELDS
    .filter((f) => !same(before[f], after[f]))
    .map((f) => ({ movieId: after.id, runId: runId ?? null, field: f, oldValue: before[f] ?? null, newValue: after[f] ?? null, source }))
  if (rows.length) await exec.insert(movieChanges).values(rows)
  return rows.length
}

// --- FILM HEALTH (admin list) ---

// Postgres regexes, bound as parameters. Keep STABLE_POSTER_RE in sync with lib/poster-url.ts.
const STABLE_POSTER_RE = String.raw`^https://(image\.tmdb\.org|[^/]+\.public\.blob\.vercel-storage\.com)/`
/** Scraper noise: doubled titles ("X  X C: R-13"), rating suffixes ("C: G"), years ("(1963)") */
const DIRTY_TITLE_RE = String.raw`(\s{2}|\sC:\s*\S+$|\(\d{4}\)\s*$)`

/** Data problems the admin list can filter by. Conditions are SQL over `movies`. */
export const FILM_ISSUES = {
  no_poster:      { label: 'Sin póster',          where: sql`coalesce(${movies.posterUrl}, '') = ''` },
  fragile_poster: { label: 'Póster externo',      where: sql`${movies.posterUrl} <> '' and ${movies.posterUrl} !~ ${STABLE_POSTER_RE}` },
  no_tmdb:        { label: 'Sin TMDB',            where: sql`${movies.tmdbId} is null and not ${movies.isEvent}` },
  // Has a TMDB id, was never compared, and is still missing TMDB-only data.
  // Films completed by hand don't count, even if never compared.
  not_enriched:   {
    label: 'Falta completar TMDB',
    where: sql`${movies.tmdbId} is not null and ${movies.tmdbSyncedAt} is null and (
      ${movies.originalLanguage} is null or ${movies.releaseDate} is null or coalesce(cardinality(${movies.genres}), 0) = 0)`,
  },
  duplicate:      { label: 'TMDB duplicado',      where: sql`(${movies.tmdbId}, ${movies.isSeries}) in (select tmdb_id, is_series from movies where tmdb_id is not null group by tmdb_id, is_series having count(*) > 1)` },
  dirty_title:    { label: 'Título sucio',        where: sql`${movies.title} ~ ${DIRTY_TITLE_RE}` },
  no_synopsis:    { label: 'Sin sinopsis',        where: sql`coalesce(${movies.synopsis}, '') = ''` },
  // Events (festivals, cycles) have no director or duration of their own.
  no_director:    { label: 'Sin director',        where: sql`coalesce(${movies.director}, '') = '' and not ${movies.isEvent}` },
  no_duration:    { label: 'Sin duración',        where: sql`${movies.durationMinutes} is null and not ${movies.isEvent}` },
} satisfies Record<string, { label: string; where: SQL }>

export type FilmIssue = keyof typeof FILM_ISSUES
export const isFilmIssue = (v: string | undefined): v is FilmIssue => !!v && v in FILM_ISSUES

/** Fields that make a film "complete"; the list shows which ones are missing. */
export const COMPLETENESS_FIELDS = [
  ['posterUrl', 'póster'], ['tmdbId', 'TMDB'], ['synopsis', 'sinopsis'], ['director', 'director'],
  ['durationMinutes', 'duración'], ['originalTitle', 'título original'], ['country', 'país'],
  ['originalLanguage', 'idioma'], ['releaseDate', 'estreno'], ['genres', 'géneros'],
] as const

/** What still makes sense for an event: no TMDB data, director, duration… */
export const EVENT_COMPLETENESS_FIELDS = [['posterUrl', 'póster'], ['synopsis', 'sinopsis']] as const

export interface AdminFilmRow {
  id: number
  title: string
  originalTitle: string | null
  posterUrl: string | null
  director: string | null
  durationMinutes: number | null
  tmdbId: number | null
  isFeatured: boolean | null
  isEvent: boolean
  isSeries: boolean
  releaseDate: string | null
  screenings: number
  lastScreening: string | null
  missing: string[]
  /** How many fields count towards completeness (fewer for events) */
  fieldCount: number
  issues: FilmIssue[]
}

export async function getAdminFilms(opts: {
  search?: string
  issue?: FilmIssue
  sort?: 'title' | 'recent'
  limit: number
  offset: number
}): Promise<{ rows: AdminFilmRow[]; total: number }> {
  const where = and(
    opts.search ? ilike(movies.title, `%${opts.search}%`) : undefined,
    opts.issue ? FILM_ISSUES[opts.issue].where : undefined,
  )
  const stats = db
    .select({
      movieId: screenings.movieId,
      n: sql<number>`count(*)::int`.as('n'),
      last: sql<string | null>`max(${screenings.date})::text`.as('last'),
    })
    .from(screenings)
    .groupBy(screenings.movieId)
    .as('stats')

  const issueFlags = Object.fromEntries(
    Object.entries(FILM_ISSUES).map(([k, v]) => [k, sql<boolean>`(${v.where})`]),
  ) as Record<FilmIssue, SQL<boolean>>

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ film: movies, screenings: sql<number>`coalesce(${stats.n}, 0)`, lastScreening: stats.last, ...issueFlags })
      .from(movies)
      .leftJoin(stats, eq(stats.movieId, movies.id))
      .where(where)
      .orderBy(...(opts.sort === 'recent' ? [sql`${stats.last} desc nulls last`, desc(movies.id)] : [asc(movies.title)]))
      .limit(opts.limit)
      .offset(opts.offset),
    db.select({ total: sql<number>`count(*)::int` }).from(movies).where(where),
  ])

  return {
    total,
    rows: rows.map((r) => {
      const f = r.film
      return {
        id: f.id,
        title: f.title,
        originalTitle: f.originalTitle,
        posterUrl: f.posterUrl,
        director: f.director,
        durationMinutes: f.durationMinutes,
        tmdbId: f.tmdbId,
        isFeatured: f.isFeatured,
        isEvent: f.isEvent,
        isSeries: f.isSeries,
        releaseDate: f.releaseDate,
        screenings: Number(r.screenings),
        lastScreening: r.lastScreening,
        fieldCount: (f.isEvent ? EVENT_COMPLETENESS_FIELDS : COMPLETENESS_FIELDS).length,
        missing: (f.isEvent ? EVENT_COMPLETENESS_FIELDS : COMPLETENESS_FIELDS).filter(([k]) => {
          const v = f[k]
          return v == null || v === '' || (Array.isArray(v) && v.length === 0)
        }).map(([, label]) => label),
        issues: (Object.keys(FILM_ISSUES) as FilmIssue[]).filter((k) => r[k]),
      }
    }),
  }
}

/** How many films have each issue, for the filter chips. */
export async function getFilmIssueCounts(): Promise<Record<FilmIssue, number> & { all: number }> {
  const cols = Object.fromEntries(
    Object.entries(FILM_ISSUES).map(([k, v]) => [k, sql<number>`(count(*) filter (where ${v.where}))::int`]),
  ) as Record<FilmIssue, SQL<number>>
  const [row] = await db.select({ all: sql<number>`count(*)::int`, ...cols }).from(movies)
  return row
}

export async function deleteMovie(id: number) {
  await db.delete(movies).where(eq(movies.id, id))
}

// --- CINEMAS ---

export interface CreateCinemaInput {
  name: string
  address?: string | null
  active?: boolean
}

export async function createCinema(data: CreateCinemaInput) {
  const result = await db.insert(cinemas).values(data).returning()
  return result[0]
}

export async function updateCinema(id: number, data: Partial<CreateCinemaInput>) {
  const result = await db.update(cinemas).set(data).where(eq(cinemas.id, id)).returning()
  return result[0] ?? null
}

export async function deleteCinema(id: number) {
  await db.delete(cinemas).where(eq(cinemas.id, id))
}

// --- ROOMS ---

export interface CreateRoomInput {
  cinemaId: number
  number: string
}

export async function createRoom(data: CreateRoomInput) {
  const result = await db.insert(rooms).values(data).returning()
  return result[0]
}

export async function updateRoom(id: number, data: Partial<CreateRoomInput>) {
  const result = await db.update(rooms).set(data).where(eq(rooms.id, id)).returning()
  return result[0] ?? null
}

export async function deleteRoom(id: number) {
  await db.delete(rooms).where(eq(rooms.id, id))
}

// --- SCREENINGS ---

export interface CreateScreeningInput {
  movieId: number
  roomId: number
  date: string
  time: string
  projectionFormat?: string | null
}

export interface ScreeningBatchResult {
  created: { date: string; time: string }[]
  /** This film already had a screening in that room at that time */
  existing: { date: string; time: string }[]
}

/** Creates one screening per date × time in one room; slots the film already has are left alone. */
export async function createScreeningsBatch(input: {
  movieId: number
  roomId: number
  dates: string[]
  times: string[]
  projectionFormat: string | null
}): Promise<ScreeningBatchResult> {
  const result: ScreeningBatchResult = { created: [], existing: [] }
  await db.transaction(async (tx) => {
    for (const date of input.dates) {
      for (const time of input.times) {
        const inserted = await tx.insert(screenings)
          .values({ movieId: input.movieId, roomId: input.roomId, date, time: `${time}:00`, projectionFormat: input.projectionFormat })
          .onConflictDoNothing()
          .returning({ id: screenings.id })
        result[inserted.length ? 'created' : 'existing'].push({ date, time })
      }
    }
  })
  return result
}

export async function updateScreening(id: number, data: Partial<CreateScreeningInput>) {
  const result = await db.update(screenings).set(data).where(eq(screenings.id, id)).returning()
  return result[0] ?? null
}

export async function deleteScreening(id: number) {
  await db.delete(screenings).where(eq(screenings.id, id))
}

export async function deleteScreeningsByIds(ids: number[]) {
  if (ids.length === 0) return
  await db.delete(screenings).where(inArray(screenings.id, ids))
}

// Bulk-reassigns every screening of `fromMovieId` at `cinemaId` to `toMovieId`.
// Used to merge scraper-created duplicates and to fix title drift across re-scrapes.
export async function reassignScreeningsMovie(cinemaId: number, fromMovieId: number, toMovieId: number) {
  const cinemaRooms = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.cinemaId, cinemaId))
  const roomIds = cinemaRooms.map((r) => r.id)
  if (roomIds.length === 0) return 0

  return db.transaction(async (tx) => {
    await dropScreeningsTakenBy(tx, fromMovieId, toMovieId, roomIds)
    const result = await tx.update(screenings)
      .set({ movieId: toMovieId })
      .where(and(eq(screenings.movieId, fromMovieId), inArray(screenings.roomId, roomIds)))
      .returning({ id: screenings.id })
    return result.length
  })
}

/**
 * Before moving `fromMovieId`'s screenings to `toMovieId`: deletes the ones `toMovieId`
 * already has at the same room and time (a screening is unique per room + time + film).
 */
export async function dropScreeningsTakenBy(exec: DbExecutor, fromMovieId: number, toMovieId: number, roomIds?: number[]) {
  await exec.execute(sql`
    delete from screenings s using screenings t
    where s.movie_id = ${fromMovieId} and t.movie_id = ${toMovieId}
      and t.room_id = s.room_id and t.date = s.date and t.time = s.time
      ${roomIds ? sql`and s.room_id in (${sql.join(roomIds.map((id) => sql`${id}`), sql`, `)})` : sql``}`)
}

/** A film's screenings summarized per cinema (all time), most recent first. */
export async function getFilmScreeningsByCinema(movieId: number) {
  return db
    .select({
      cinemaId: cinemas.id,
      cinema: cinemas.name,
      total: sql<number>`count(*)::int`,
      upcoming: sql<number>`(count(*) filter (where ${screenings.date} >= ${AR_TODAY}))::int`,
      first: sql<string>`min(${screenings.date})::text`,
      last: sql<string>`max(${screenings.date})::text`,
    })
    .from(screenings)
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .innerJoin(cinemas, eq(rooms.cinemaId, cinemas.id))
    .where(eq(screenings.movieId, movieId))
    .groupBy(cinemas.id, cinemas.name)
    .orderBy(sql`max(${screenings.date}) desc`)
}

export async function getMovieChanges(movieId: number, limit = 20) {
  return db
    .select()
    .from(movieChanges)
    .where(eq(movieChanges.movieId, movieId))
    .orderBy(desc(movieChanges.createdAt), desc(movieChanges.id))
    .limit(limit)
}
