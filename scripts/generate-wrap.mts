// Generates the frozen wrap snapshot for a given year.
//
//   npm run wrap:generate            # current year
//   npm run wrap:generate -- 2026    # explicit year
//
// Reads the DB (read-only) and writes lib/wrap/data/<year>.json, which is
// committed and imported statically by /wrap. Re-run it after enriching the
// DB with TMDB data so the country/language/genre/decade slides show up.

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import type { WrapData, WrapFilm, WrapCount } from '../lib/wrap/types.ts'
import { toCountryCode, formatCountry } from '../lib/country.ts'

/** Minimum share of films with data for an enrichment section to be included. */
const COVERAGE_THRESHOLD = 0.6

/** Editorial picks per year (the data alone would pick the most screened film). */
interface Editorial {
  filmOfYearTmdbId?: number
  filmOfYearExtraCinemas?: string[]
  /** Remakes checked by hand (TMDB's "remake" keyword is noisy). `originalTitle`/`originalDirector` override TMDB's. */
  remakes?: { tmdbId: number; originalTmdbId: number; originalTitle?: string; originalDirector?: string }[]
}
const EDITORIAL: Record<number, Editorial> = {
  2026: {
    // La Odisea (Nolan). Cosmos also showed it but the scraper didn't catch those screenings.
    filmOfYearTmdbId: 1368337,
    filmOfYearExtraCinemas: ['Cosmos UBA'],
    remakes: [
      { tmdbId: 950028, originalTmdbId: 717675 }, // La invitación ← Sentimental (Cesc Gay, 2020)
      { tmdbId: 848700, originalTmdbId: 8286 }, // Minotauro ← La mujer infiel (Chabrol, 1969)
      { tmdbId: 701387, originalTmdbId: 11297, originalTitle: 'Save the Green Planet!', originalDirector: 'Jang Joon-hwan' }, // Bugonia ← Save the Green Planet! (Jang Joon-hwan, 2003)
    ],
  },
}

/** Films released from CLASSIC_FROM to CLASSIC_TO (both included) count as classics (classics slide).
 *  Older ones are left to the decades slide, which already features the oldest film. */
const CLASSIC_FROM = 1960
const CLASSIC_TO = 1980
/** Films at least this old count as "older" in the new releases vs older contrast (decades slide). */
const OLDER_AGE = 10
/** Films released in the last this-many years (plus the current one) count as new releases. */
const RECENT_YEARS = 4

/** Our own country: shown apart on the countries slide. */
const HOME_COUNTRY = 'AR'

const year = Number(process.argv[2] ?? new Date().getFullYear())
if (!Number.isInteger(year) || year < 2000) {
  console.error(`Invalid year: ${process.argv[2]}`)
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set (run with --env-file=.env)')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query('SET default_transaction_read_only = on')

// Optional columns that a future TMDB backfill may add.
const { rows: colRows } = await client.query<{ column_name: string }>(
  `SELECT column_name FROM information_schema.columns WHERE table_name = 'movies'`,
)
const cols = new Set(colRows.map((r) => r.column_name))
const languageExpr = cols.has('original_language') ? 'm.original_language' : 'NULL'
const releaseYearExpr = cols.has('release_date')
  ? 'EXTRACT(YEAR FROM m.release_date)::int'
  : cols.has('release_year')
    ? 'm.release_year'
    : 'NULL'
const eventExpr = cols.has('is_event') ? 'm.is_event' : 'false'

interface Row {
  movie_id: number
  tmdb_id: number | null
  title: string
  poster: string | null
  director: string | null
  duration: number | null
  country: string | null
  genres: string[] | null
  language: string | null
  release_year: number | null
  synopsis: string | null
  original_title: string | null
  is_event: boolean
  cinema: string | null
  date: string
  time: string
}

const { rows: allRows } = await client.query<Row>(
  `SELECT m.id AS movie_id, m.tmdb_id, m.title, m.poster_url AS poster, m.director,
          m.duration_minutes AS duration, m.country, m.genres, m.synopsis, m.original_title,
          ${languageExpr} AS language, ${releaseYearExpr} AS release_year, ${eventExpr} AS is_event,
          c.name AS cinema, to_char(s.date, 'YYYY-MM-DD') AS date, s.time::text AS time
     FROM screenings s
     JOIN movies m ON m.id = s.movie_id
     LEFT JOIN rooms r ON r.id = s.room_id
     LEFT JOIN cinemas c ON c.id = r.cinema_id
    WHERE s.date BETWEEN $1 AND $2
      AND COALESCE(s.active, true)`,
  [`${year}-01-01`, `${year}-12-31`],
)
await client.end()

// Events (festivals, cycles, short film sessions) aren't films: left out of every number.
const rows = allRows.filter((r) => !r.is_event)

if (rows.length === 0) {
  console.error(`No screenings found for ${year}`)
  process.exit(1)
}

// ── Group movie rows into films ────────────────────────────────────────────
// Some films exist as several movie rows (e.g. "EL DESPRECIO (1963)" and
// "EL DESPRECIO"); they share a tmdb_id, so group by that when present.

interface FilmAcc {
  key: string
  rowsByMovie: Map<number, Row>
  screeningsByMovie: Map<number, number>
  screenings: number
  cinemas: Set<string>
}

const filmKey = (r: Row) => (r.tmdb_id ? `tmdb:${r.tmdb_id}` : `movie:${r.movie_id}`)

const films = new Map<string, FilmAcc>()
for (const r of rows) {
  const key = filmKey(r)
  let f = films.get(key)
  if (!f) {
    f = { key, rowsByMovie: new Map(), screeningsByMovie: new Map(), screenings: 0, cinemas: new Set() }
    films.set(key, f)
  }
  f.rowsByMovie.set(r.movie_id, r)
  f.screeningsByMovie.set(r.movie_id, (f.screeningsByMovie.get(r.movie_id) ?? 0) + 1)
  f.screenings++
  if (r.cinema) f.cinemas.add(r.cinema)
}

/** Pick the representative row: the movie row with most screenings, preferring one with a poster. */
function representative(f: FilmAcc): Row {
  const candidates = [...f.rowsByMovie.values()].sort(
    (a, b) =>
      Number(!!b.poster) - Number(!!a.poster) ||
      f.screeningsByMovie.get(b.movie_id)! - f.screeningsByMovie.get(a.movie_id)!,
  )
  const best = candidates[0]
  // Fill gaps from sibling rows.
  const pick = <K extends keyof Row>(k: K) => best[k] ?? candidates.find((c) => c[k] != null)?.[k] ?? null
  return {
    ...best,
    poster: pick('poster'),
    director: pick('director'),
    duration: pick('duration'),
    country: pick('country'),
    genres: best.genres?.length ? best.genres : (candidates.find((c) => c.genres?.length)?.genres ?? null),
    language: pick('language'),
    release_year: pick('release_year'),
  }
}

const filmList = [...films.values()].map((f) => ({ acc: f, row: representative(f) }))

function toWrapFilm({ acc, row }: (typeof filmList)[number]): WrapFilm {
  return {
    id: row.movie_id,
    title: row.title.trim(),
    poster: row.poster,
    director: row.director,
    durationMinutes: row.duration,
    genres: row.genres?.slice(0, 2) ?? [],
    screenings: acc.screenings,
    cinemas: [...acc.cinemas].sort(),
  }
}

const byScreenings = [...filmList].sort(
  (a, b) => b.acc.screenings - a.acc.screenings || b.acc.cinemas.size - a.acc.cinemas.size,
)

// ── Totals ─────────────────────────────────────────────────────────────────

const filmDuration = new Map(filmList.map((f) => [f.acc.key, f.row.duration]))
let minutes = 0
let screeningsWithoutDuration = 0
for (const r of rows) {
  const d = filmDuration.get(filmKey(r))
  if (d) minutes += d
  else screeningsWithoutDuration++
}

// ── Cinemas ────────────────────────────────────────────────────────────────

const cinemaMap = new Map<string, { screenings: number; films: Set<string> }>()
for (const r of rows) {
  if (!r.cinema) continue
  const c = cinemaMap.get(r.cinema) ?? { screenings: 0, films: new Set() }
  c.screenings++
  c.films.add(filmKey(r))
  cinemaMap.set(r.cinema, c)
}
const cinemas = [...cinemaMap.entries()]
  .map(([name, c]) => ({ name, screenings: c.screenings, films: c.films.size }))
  .sort((a, b) => b.screenings - a.screenings)

const maxEntry = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]

// ── Favorites: each cinema's most screened film ────────────────────────────
// Only positive evidence (screenings we have), so gaps in other cinemas' data
// can't make it wrong — unlike "only shown here".

const perCinemaFilm = new Map<string, Map<string, number>>()
for (const r of rows) {
  if (!r.cinema) continue
  const m = perCinemaFilm.get(r.cinema) ?? new Map<string, number>()
  m.set(filmKey(r), (m.get(filmKey(r)) ?? 0) + 1)
  perCinemaFilm.set(r.cinema, m)
}
const filmByKey = new Map(filmList.map((f) => [f.acc.key, f]))
const favorites = {
  cinemas: cinemas.map((c) => {
    const [key, n] = maxEntry(perCinemaFilm.get(c.name)!)
    return { name: c.name, film: toWrapFilm(filmByKey.get(key)!), screeningsHere: n }
  }),
  inAll: filmList.filter((f) => f.acc.cinemas.size === cinemas.length).length,
}

// ── Rhythm ─────────────────────────────────────────────────────────────────

const monthly = Array<number>(12).fill(0)
const perDay = new Map<string, number>()
const perHour = new Map<number, number>()
for (const r of rows) {
  monthly[Number(r.date.slice(5, 7)) - 1]++
  perDay.set(r.date, (perDay.get(r.date) ?? 0) + 1)
  const h = Number(r.time.slice(0, 2))
  perHour.set(h, (perHour.get(h) ?? 0) + 1)
}
const [busiestDate, busiestDayCount] = maxEntry(perDay)
const [topHour, topHourCount] = maxEntry(perHour)

// ── Directors ──────────────────────────────────────────────────────────────

const directorMap = new Map<string, { titles: string[]; tmdbIds: number[] }>()
for (const f of byScreenings) {
  for (const name of (f.row.director ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const d = directorMap.get(name) ?? { titles: [], tmdbIds: [] }
    d.titles.push(f.row.title.trim())
    if (f.row.tmdb_id) d.tmdbIds.push(f.row.tmdb_id)
    directorMap.set(name, d)
  }
}
const topDirectors = [...directorMap.entries()]
  .filter(([, d]) => d.titles.length > 1)
  .sort((a, b) => b[1].titles.length - a[1].titles.length || a[0].localeCompare(b[0]))
  .slice(0, 5)

// ── TMDB portraits ─────────────────────────────────────────────────────────

type Crew = { name?: string; job?: string; profile_path?: string | null }
const creditsCache = new Map<number, Crew[]>()
async function crew(tmdbId: number): Promise<Crew[]> {
  const key = process.env.TMDB_API_KEY
  if (!key) return []
  if (!creditsCache.has(tmdbId)) {
    try {
      const res = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}/credits?api_key=${key}`)
      creditsCache.set(tmdbId, res.ok ? (((await res.json()) as { crew?: Crew[] }).crew ?? []) : [])
    } catch {
      creditsCache.set(tmdbId, [])
    }
  }
  return creditsCache.get(tmdbId)!
}
const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const profile = (path: string | null | undefined) => (path ? `https://image.tmdb.org/t/p/w185${path}` : null)

/** Photo of a director, looked up in the credits of one of their films. */
async function directorPortrait(name: string, tmdbIds: number[]): Promise<string | null> {
  for (const id of tmdbIds) {
    const directors = (await crew(id)).filter((c) => c.job === 'Director')
    const match = directors.find((c) => c.name && strip(c.name) === strip(name))
      ?? (directors.length === 1 ? directors[0] : undefined)
    if (match?.profile_path) return profile(match.profile_path)
  }
  return null
}

const directors = await Promise.all(topDirectors.map(async ([name, d]) => ({
  name, films: d.titles, photo: await directorPortrait(name, d.tmdbIds),
})))

// ── Enrichment-dependent sections ──────────────────────────────────────────

const languageNames = new Intl.DisplayNames(['es'], { type: 'language' })

function displayLanguage(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  try {
    const name = languageNames.of(s) ?? s
    return name.charAt(0).toUpperCase() + name.slice(1)
  } catch {
    return s
  }
}

function tally(values: (string | null)[][], limit = 5): { counts: WrapCount[]; covered: number } {
  const map = new Map<string, number>()
  let covered = 0
  for (const vs of values) {
    const clean = [...new Set(vs.filter((v): v is string => !!v))]
    if (clean.length) covered++
    for (const v of clean) map.set(v, (map.get(v) ?? 0) + 1)
  }
  const counts = [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }))
  return { counts, covered }
}

const total = filmList.length
const enough = (covered: number) => covered / total >= COVERAGE_THRESHOLD

// Countries by ISO code ("AR"), shown in Spanish with the code kept for the flag.
const countryCodes = (f: (typeof filmList)[number]) =>
  [...new Set((f.row.country ?? '').split(',').map((c) => toCountryCode(c)).filter((c): c is string => !!c))]
const withCountry = filmList.map(countryCodes).filter((cs) => cs.length)
const homeFilms = withCountry.filter((cs) => cs.includes(HOME_COUNTRY)).length
const foreign = withCountry.filter((cs) => !cs.includes(HOME_COUNTRY))
const foreignTally = tally(foreign, 100)
const countryTally = {
  covered: withCountry.length,
  data: {
    home: { name: formatCountry(HOME_COUNTRY), count: homeFilms, code: HOME_COUNTRY },
    foreignFilms: foreign.length,
    foreignCountries: new Set(foreign.flat()).size,
    top: foreignTally.counts.map((c) => ({ name: formatCountry(c.name), count: c.count, code: c.name })),
  },
}

// Languages, each with the flags of the countries whose films spoke it.
const languageOf = (f: (typeof filmList)[number]) => (f.row.language ? displayLanguage(f.row.language) : null)
const languageTally = tally(filmList.map((f) => [languageOf(f)]))
const languageCounts: WrapCount[] = languageTally.counts.map((l) => {
  const byCountry = new Map<string, number>()
  for (const f of filmList) {
    if (languageOf(f) !== l.name) continue
    for (const c of countryCodes(f)) byCountry.set(c, (byCountry.get(c) ?? 0) + 1)
  }
  const codes = [...byCountry.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
  return { ...l, codes }
})
const genreTally = tally(filmList.map((f) => f.row.genres ?? []))

const withYear = filmList.filter((f) => f.row.release_year)
// The current decade dwarfs the rest (new releases), so it's reported apart.
const currentDecade = Math.floor(year / 10) * 10
const decadeOf = (y: number) => Math.floor(y / 10) * 10
const older = withYear.filter((f) => decadeOf(f.row.release_year!) < currentDecade)
const decadeTally = tally(older.map((f) => [`${decadeOf(f.row.release_year!)}s`]), 20)
decadeTally.counts.sort((a, b) => a.name.localeCompare(b.name))
const oldest = [...withYear].sort((a, b) => a.row.release_year! - b.row.release_year!)[0]
const recentFrom = year - RECENT_YEARS
const recentCount = withYear.filter((f) => f.row.release_year! >= recentFrom).length
const olderCount = withYear.filter((f) => f.row.release_year! <= year - OLDER_AGE).length
const classics = withYear
  .filter((f) => f.row.release_year! >= CLASSIC_FROM && f.row.release_year! <= CLASSIC_TO)
  .sort((a, b) => b.acc.screenings - a.acc.screenings || a.row.release_year! - b.row.release_year!)

// ── Adaptations (TMDB keywords) ─────────────────────────────────────────────

const BOOK_KEYWORDS = /^based on (novel or book|short story|novel|book)$/
const TRUE_KEYWORDS = /^(based on true story|based on real person|biography)$/

async function keywords(tmdbId: number): Promise<string[]> {
  const key = process.env.TMDB_API_KEY
  if (!key) return []
  try {
    const res = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}/keywords?api_key=${key}`)
    if (!res.ok) return []
    return (((await res.json()) as { keywords?: { name: string }[] }).keywords ?? []).map((k) => k.name.toLowerCase())
  } catch {
    return []
  }
}

const withTmdb = byScreenings.filter((f) => f.row.tmdb_id)
const filmKeywords = new Map<string, string[]>()
for (let i = 0; i < withTmdb.length; i += 10) {
  const batch = withTmdb.slice(i, i + 10)
  const kws = await Promise.all(batch.map((f) => keywords(f.row.tmdb_id!)))
  batch.forEach((f, j) => filmKeywords.set(f.acc.key, kws[j]))
}
const books = withTmdb.filter((f) => filmKeywords.get(f.acc.key)!.some((k) => BOOK_KEYWORDS.test(k)))
const trueStories = withTmdb.filter((f) => filmKeywords.get(f.acc.key)!.some((k) => TRUE_KEYWORDS.test(k)))
// Posters already on the classics slide aren't repeated on the adaptations one.
const classicsShown = new Set(classics.slice(0, 6).map((f) => f.acc.key))
const keywordCoverage = [...filmKeywords.values()].filter((k) => k.length).length

// ── Editorial film of the year ─────────────────────────────────────────────

const editorial = EDITORIAL[year] ?? {}
const pickedFilm = editorial.filmOfYearTmdbId
  ? filmList.find((f) => f.acc.key === `tmdb:${editorial.filmOfYearTmdbId}`)
  : undefined
if (editorial.filmOfYearTmdbId && !pickedFilm) console.warn(`  ⚠ Editorial film ${editorial.filmOfYearTmdbId} has no screenings in ${year}; using the most screened`)
const filmOfYear = pickedFilm ?? byScreenings[0]

// ── Remakes (editorial) ─────────────────────────────────────────────────────

interface TmdbMovie {
  title?: string
  release_date?: string
  poster_path?: string | null
  production_countries?: { iso_3166_1: string }[]
  credits?: { crew?: Crew[] }
}
async function tmdbMovie(tmdbId: number): Promise<TmdbMovie | null> {
  const key = process.env.TMDB_API_KEY
  if (!key) return null
  try {
    const res = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?append_to_response=credits&language=es-AR&api_key=${key}`)
    return res.ok ? ((await res.json()) as TmdbMovie) : null
  } catch {
    return null
  }
}

const remakes = (
  await Promise.all((editorial.remakes ?? []).map(async (r) => {
    const film = filmList.find((f) => f.acc.key === `tmdb:${r.tmdbId}`)
    if (!film) {
      console.warn(`  ⚠ Remake ${r.tmdbId} has no screenings in ${year}; skipped`)
      return null
    }
    const o = await tmdbMovie(r.originalTmdbId)
    if (!o) {
      console.warn(`  ⚠ Couldn't fetch original ${r.originalTmdbId} from TMDB; skipped`)
      return null
    }
    const country = o.production_countries?.[0]?.iso_3166_1
    return {
      film: { ...toWrapFilm(film), year: film.row.release_year },
      original: {
        title: r.originalTitle ?? o.title ?? '',
        year: o.release_date ? Number(o.release_date.slice(0, 4)) : null,
        director: r.originalDirector ?? (o.credits?.crew?.filter((c) => c.job === 'Director').map((c) => c.name).join(', ') || null),
        country: country ? formatCountry(country) : null,
        poster: o.poster_path ? `https://image.tmdb.org/t/p/w342${o.poster_path}` : null,
      },
    }
  }))
)
  .filter((r): r is NonNullable<typeof r> => !!r)
  .sort((a, b) => b.film.screenings - a.film.screenings)
  .slice(0, 3)

/** Director portrait from TMDB (larger size), for the film of the year. */
async function directorPhoto(tmdbId: number | null): Promise<string | null> {
  if (!tmdbId) return null
  const path = (await crew(tmdbId)).find((c) => c.job === 'Director' && c.profile_path)?.profile_path
  return path ? `https://image.tmdb.org/t/p/w500${path}` : null
}

// ── Output ─────────────────────────────────────────────────────────────────

const dates = rows.map((r) => r.date).sort()
const longest = [...filmList].filter((f) => f.row.duration).sort((a, b) => b.row.duration! - a.row.duration!)[0]

const data: WrapData = {
  year,
  generatedAt: new Date().toISOString(),
  range: { from: dates[0], to: dates[dates.length - 1] },
  totals: {
    films: total,
    screenings: rows.length,
    cinemas: cinemas.length,
    minutes,
    screeningsWithoutDuration,
  },
  filmOfYear: {
    ...toWrapFilm(filmOfYear),
    cinemas: [...new Set([...toWrapFilm(filmOfYear).cinemas, ...(pickedFilm ? editorial.filmOfYearExtraCinemas ?? [] : [])])].sort(),
    editorial: !!pickedFilm,
    directorPhoto: await directorPhoto(filmOfYear.row.tmdb_id),
  },
  top: byScreenings.slice(0, 5).map(toWrapFilm),
  longest: longest ? toWrapFilm(longest) : null,
  cinemas,
  favorites,
  rhythm: {
    monthly,
    busiestDay: { date: busiestDate, screenings: busiestDayCount },
    topHour: { hour: topHour, screenings: topHourCount },
  },
  directors,
  countries: enough(countryTally.covered) ? countryTally.data : null,
  languages: enough(languageTally.covered) ? languageCounts : null,
  genres: enough(genreTally.covered) ? genreTally.counts : null,
  decades:
    enough(withYear.length) && oldest
      ? {
        decades: decadeTally.counts,
        currentDecade: { name: `${currentDecade}s`, count: withYear.length - older.length },
        contrast: { recent: recentCount, recentFrom, older: olderCount, olderAge: OLDER_AGE },
        oldest: {
          ...toWrapFilm(oldest),
          year: oldest.row.release_year!,
          originalTitle: oldest.row.original_title,
          country: oldest.row.country ? formatCountry(oldest.row.country) : null,
          synopsis: oldest.row.synopsis,
        },
      }
      : null,
  classics: classics.length
    ? { total: classics.length, from: CLASSIC_FROM, to: CLASSIC_TO, top: classics.slice(0, 6).map((f) => ({ ...toWrapFilm(f), year: f.row.release_year! })) }
    : null,
  remakes: remakes.length ? remakes : null,
  adaptations: enough(keywordCoverage) && books.length
    ? { books: books.length, trueStories: trueStories.length, top: books.filter((f) => !classicsShown.has(f.acc.key)).slice(0, 6).map(toWrapFilm) }
    : null,
  coverage: {
    country: countryTally.covered,
    language: languageTally.covered,
    genres: genreTally.covered,
    releaseYear: withYear.length,
  },
}

const out = resolve(dirname(fileURLToPath(import.meta.url)), `../lib/wrap/data/${year}.json`)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(data, null, 2) + '\n')

const pct = (n: number) => `${n}/${total} (${Math.round((n / total) * 100)}%)`
console.log(`Wrap ${year} → ${out}`)
console.log(`  ${total} films · ${rows.length} screenings · ${cinemas.length} cinemas · ${minutes} min`)
console.log(`  Film of the year: ${data.filmOfYear.title} (${data.filmOfYear.screenings})${data.filmOfYear.editorial ? ' [editorial]' : ''} · photo: ${data.filmOfYear.directorPhoto ? 'yes' : 'no'}`)
console.log(`  Classics (${CLASSIC_FROM}–${CLASSIC_TO}): ${data.classics?.total ?? 0} · events left out: ${new Set(allRows.filter((r) => r.is_event).map((r) => r.movie_id)).size} (${allRows.length - rows.length} screenings)`)
console.log(`  New releases (≥${recentFrom}): ${recentCount} · favorites: ${favorites.cinemas.map((c) => `${c.name} ${c.film.title} (${c.screeningsHere})`).join(', ')} · in all: ${favorites.inAll}`)
console.log(`  Remakes: ${remakes.map((r) => `${r.film.title} ← ${r.original.title} (${r.original.director}, ${r.original.year})`).join(' · ') || 'none'}`)
console.log(`  Adaptations: ${books.length} books, ${trueStories.length} true stories (keywords for ${pct(keywordCoverage)})${data.adaptations ? '' : '  → hidden'}`)
console.log('  Coverage (needs ≥60% to show the slide):')
console.log(`    country      ${pct(countryTally.covered)}${data.countries ? '' : '  → hidden'}`)
console.log(`    language     ${pct(languageTally.covered)}${data.languages ? '' : '  → hidden'}`)
console.log(`    genres       ${pct(genreTally.covered)}${data.genres ? '' : '  → hidden'}`)
console.log(`    release year ${pct(withYear.length)}${data.decades ? '' : '  → hidden'}`)
