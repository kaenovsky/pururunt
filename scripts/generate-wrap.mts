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
const EDITORIAL: Record<number, { filmOfYearTmdbId?: number; filmOfYearExtraCinemas?: string[] }> = {
  // La Odisea (Nolan). Cosmos also showed it but the scraper didn't catch those screenings.
  2026: { filmOfYearTmdbId: 1368337, filmOfYearExtraCinemas: ['Cosmos UBA'] },
}

/** Films at least this old count as classics. */
const CLASSIC_AGE = 25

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
  cinema: string | null
  date: string
  time: string
}

const { rows } = await client.query<Row>(
  `SELECT m.id AS movie_id, m.tmdb_id, m.title, m.poster_url AS poster, m.director,
          m.duration_minutes AS duration, m.country, m.genres, m.synopsis, m.original_title,
          ${languageExpr} AS language, ${releaseYearExpr} AS release_year,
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
const maxEntry = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]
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

// Tally by ISO code ("AR"), shown in Spanish with the code kept for the flag.
const countryCodeTally = tally(filmList.map((f) => (f.row.country ?? '').split(',').map((c) => toCountryCode(c))))
const countryTally = {
  covered: countryCodeTally.covered,
  counts: countryCodeTally.counts.map((c) => ({ name: formatCountry(c.name), count: c.count, code: c.name })),
}
const languageTally = tally(filmList.map((f) => [f.row.language ? displayLanguage(f.row.language) : null]))
const genreTally = tally(filmList.map((f) => f.row.genres ?? []))

const withYear = filmList.filter((f) => f.row.release_year)
// The current decade dwarfs the rest (new releases), so it's reported apart.
const currentDecade = Math.floor(year / 10) * 10
const decadeOf = (y: number) => Math.floor(y / 10) * 10
const older = withYear.filter((f) => decadeOf(f.row.release_year!) < currentDecade)
const decadeTally = tally(older.map((f) => [`${decadeOf(f.row.release_year!)}s`]), 20)
decadeTally.counts.sort((a, b) => a.name.localeCompare(b.name))
const oldest = [...withYear].sort((a, b) => a.row.release_year! - b.row.release_year!)[0]
const classics = withYear
  .filter((f) => f.row.release_year! <= year - CLASSIC_AGE)
  .sort((a, b) => b.acc.screenings - a.acc.screenings || a.row.release_year! - b.row.release_year!)

// ── Editorial film of the year ─────────────────────────────────────────────

const editorial = EDITORIAL[year] ?? {}
const pickedFilm = editorial.filmOfYearTmdbId
  ? filmList.find((f) => f.acc.key === `tmdb:${editorial.filmOfYearTmdbId}`)
  : undefined
if (editorial.filmOfYearTmdbId && !pickedFilm) console.warn(`  ⚠ Editorial film ${editorial.filmOfYearTmdbId} has no screenings in ${year}; using the most screened`)
const filmOfYear = pickedFilm ?? byScreenings[0]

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
  rhythm: {
    monthly,
    busiestDay: { date: busiestDate, screenings: busiestDayCount },
    topHour: { hour: topHour, screenings: topHourCount },
  },
  directors,
  countries: enough(countryTally.covered) ? countryTally.counts : null,
  languages: enough(languageTally.covered) ? languageTally.counts : null,
  genres: enough(genreTally.covered) ? genreTally.counts : null,
  decades:
    enough(withYear.length) && oldest
      ? {
        decades: decadeTally.counts,
        currentDecade: { name: `${currentDecade}s`, count: withYear.length - older.length },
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
    ? { total: classics.length, top: classics.slice(0, 6).map((f) => ({ ...toWrapFilm(f), year: f.row.release_year! })) }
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
console.log(`  Classics (≥${CLASSIC_AGE} years): ${data.classics?.total ?? 0}`)
console.log('  Coverage (needs ≥60% to show the slide):')
console.log(`    country      ${pct(countryTally.covered)}${data.countries ? '' : '  → hidden'}`)
console.log(`    language     ${pct(languageTally.covered)}${data.languages ? '' : '  → hidden'}`)
console.log(`    genres       ${pct(genreTally.covered)}${data.genres ? '' : '  → hidden'}`)
console.log(`    release year ${pct(withYear.length)}${data.decades ? '' : '  → hidden'}`)
