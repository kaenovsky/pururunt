import 'server-only'
// Is this TMDB entry really the film the cinema is showing?
//
// The scraper used to take TMDB's first search result, so some films point to a
// different movie with the same title (EL ÁNGEL → Buñuel's instead of Ortega's).
// assessMatch() flags those; findMatch() searches and scores candidates, and asks
// the LLM only when the scores don't settle it.

import OpenAI from 'openai'
import { fetchTmdbDetails, searchTmdb, type TmdbDetails } from '@/lib/scraper/tmdb'
import { cleanTitle } from './compare'
import { compareDirectors, strip } from './names'

export { compareDirectors, samePerson } from './names'

export interface FilmContext {
  id: number
  title: string
  originalTitle: string | null
  director: string | null
  durationMinutes: number | null
  synopsis: string | null
  /** Year of the film's first screening in our DB */
  screeningYear: number | null
}

// ── Assessing the current match ────────────────────────────────────────────

export function assessMatch(film: FilmContext, d: TmdbDetails) {
  const reasons: string[] = []
  const dir = compareDirectors(film.director, d.director)
  if (dir === 'mismatch') reasons.push(`director distinto (base: ${film.director}; TMDB: ${d.director})`)
  if (film.durationMinutes && d.runtime && Math.abs(film.durationMinutes - d.runtime) > 30) {
    reasons.push(`duración muy distinta (base: ${film.durationMinutes} min; TMDB: ${d.runtime} min)`)
  }
  const year = d.releaseDate ? Number(d.releaseDate.slice(0, 4)) : null
  if (year && film.screeningYear && year > film.screeningYear + 1) {
    reasons.push(`TMDB la fecha en ${year}, después de su primera función (${film.screeningYear})`)
  }
  return { ok: reasons.length === 0, director: dir, reasons }
}

// ── Finding the right TMDB entry ───────────────────────────────────────────

export interface Candidate {
  id: number
  title: string
  originalTitle: string | null
  year: number | null
  director: string | null
  runtime: number | null
  overview: string | null
  posterUrl: string | null
  score: number
  details: TmdbDetails
}

const normTitle = (s: string) => strip(s).replace(/[^a-z0-9]+/g, ' ').trim()

function score(film: FilmContext, c: Omit<Candidate, 'score'>) {
  let s = 0
  const wanted = [cleanTitle(film.title).query, film.originalTitle].filter(Boolean).map((t) => normTitle(t!))
  const have = [c.title, c.originalTitle].filter(Boolean).map((t) => normTitle(t!))
  if (wanted.some((w) => have.includes(w))) s += 3
  else if (wanted.some((w) => have.some((h) => h.includes(w) || w.includes(h)))) s += 1

  const dir = compareDirectors(film.director, c.director)
  if (dir === 'match') s += 4
  if (dir === 'mismatch') s -= 4

  if (film.durationMinutes && c.runtime) {
    const diff = Math.abs(film.durationMinutes - c.runtime)
    if (diff <= 5) s += 2
    else if (diff <= 10) s += 1
    else if (diff > 30) s -= 3
  }
  if (c.year && film.screeningYear && c.year > film.screeningYear + 1) s -= 5
  return s
}

export type MatchResult =
  /** confident=false: a plausible pick that still needs the editor's OK (see doubts) */
  | { kind: 'match'; tmdbId: number; by: 'rule' | 'ai'; reason: string; candidate: Candidate; confident: boolean; doubt?: string }
  | { kind: 'none'; by: 'rule' | 'ai'; reason: string; candidates: Candidate[] }
  | { kind: 'unresolved'; reason: string; candidates: Candidate[] }

export async function findMatch(film: FilmContext): Promise<MatchResult> {
  const { query, year } = cleanTitle(film.title)
  const queries: [string, number | undefined][] = [[query, year ? Number(year) : undefined]]
  if (year) queries.push([query, undefined])
  if (film.originalTitle && normTitle(film.originalTitle) !== normTitle(query)) queries.push([film.originalTitle, undefined])

  const ids: number[] = []
  for (const [q, y] of queries) {
    try {
      for (const r of await searchTmdb(q, y)) if (!ids.includes(r.id)) ids.push(r.id)
    } catch {
      // keep going with the other queries
    }
  }

  const details = await Promise.all(ids.slice(0, 6).map((id) => fetchTmdbDetails(id).then((d) => (d ? { id, d } : null))))
  const candidates: Candidate[] = details
    .filter((x): x is { id: number; d: TmdbDetails } => !!x)
    .map(({ id, d }) => {
      const base = {
        id,
        title: d.title ?? '',
        originalTitle: d.originalTitle,
        year: d.releaseDate ? Number(d.releaseDate.slice(0, 4)) : null,
        director: d.director,
        runtime: d.runtime,
        overview: d.synopsis,
        posterUrl: d.posterUrl,
        details: d,
      }
      return { ...base, score: score(film, base) }
    })
    .sort((a, b) => b.score - a.score)

  if (!candidates.length) return { kind: 'none', by: 'rule', reason: 'TMDB no devolvió ningún resultado', candidates }

  const [best, second] = candidates
  if (best.score >= 5 && (!second || second.score <= best.score - 3) && compareDirectors(film.director, best.director) !== 'mismatch') {
    return { kind: 'match', tmdbId: best.id, by: 'rule', reason: `Coincide ${describeEvidence(film, best)}`, candidate: best, confident: true }
  }

  const ai = await askLlm(film, candidates)
  if (!ai) return { kind: 'unresolved', reason: 'No se pudo decidir automáticamente', candidates }
  if (ai.choice == null) return { kind: 'none', by: 'ai', reason: ai.reason, candidates }
  const chosen = candidates.find((c) => c.id === ai.choice)
  if (!chosen) return { kind: 'unresolved', reason: 'La IA eligió un candidato inexistente', candidates }
  const doubt = aiDoubt(film, chosen, candidates)
  return { kind: 'match', tmdbId: chosen.id, by: 'ai', reason: ai.reason, candidate: chosen, confident: !doubt, doubt }
}

/** Hard checks the LLM's pick must pass to be applied without review. */
function aiDoubt(film: FilmContext, chosen: Candidate, candidates: Candidate[]): string | undefined {
  if (film.durationMinutes && chosen.runtime && Math.abs(film.durationMinutes - chosen.runtime) > 10) {
    return `la duración no coincide (${film.durationMinutes} vs ${chosen.runtime} min)`
  }
  // Homonyms: picking an old film when a recent one has the same title (remake vs. classic re-release).
  const y = film.screeningYear
  const isRecent = (c: Candidate) => !!(c.year && y && c.year >= y - 1)
  const sameTitle = (c: Candidate) => normTitle(c.title) === normTitle(chosen.title) || (!!c.originalTitle && !!chosen.originalTitle && normTitle(c.originalTitle) === normTitle(chosen.originalTitle))
  if (y && !isRecent(chosen)) {
    const recent = candidates.find((c) => c.id !== chosen.id && isRecent(c) && sameTitle(c))
    if (recent) return `hay otra "${recent.title}" de ${recent.year}: ¿reestreno del clásico o la nueva?`
  }
  return undefined
}

function describeEvidence(film: FilmContext, c: Candidate) {
  const bits = ['el título']
  if (compareDirectors(film.director, c.director) === 'match') bits.push('el director')
  if (film.durationMinutes && c.runtime && Math.abs(film.durationMinutes - c.runtime) <= 10) bits.push('la duración')
  return bits.join(', ').replace(/, ([^,]*)$/, ' y $1')
}

// ── LLM tie-breaker ────────────────────────────────────────────────────────

const SCHEMA = {
  type: 'object',
  properties: {
    choice: { type: 'string', description: 'El id del candidato que es la misma película, como string, o "none".' },
    reason: { type: 'string', description: 'Una oración corta en español explicando la decisión.' },
  },
  required: ['choice', 'reason'],
  additionalProperties: false,
} as const

async function askLlm(film: FilmContext, candidates: Candidate[]): Promise<{ choice: number | null; reason: string } | null> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) return null
  const client = new OpenAI({ apiKey })
  const cut = (s: string | null, n: number) => (s && s.length > n ? `${s.slice(0, n)}…` : s)

  try {
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_TMDB_MATCH_MODEL || 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'Ayudás a una cartelera de cines alternativos de Buenos Aires (cine de autor, nacional, clásicos y ' +
            'reestrenos) a asociar cada película con su ficha correcta de TMDB. Te paso los datos que publicó el cine ' +
            'y una lista de candidatos de TMDB. Elegí el candidato que sea la MISMA película (no una homónima, ' +
            'remake ni secuela). Pistas: el director es la señal más fuerte; la duración suele coincidir con un margen ' +
            'de pocos minutos; la película puede ser un estreno o un clásico reestrenado, pero no puede estrenarse ' +
            'después de su primera función. Muchas son argentinas o de nicho y pueden no estar en TMDB: si ningún ' +
            'candidato es claramente la misma película, respondé "none". Ante la duda, "none".',
        },
        {
          role: 'user',
          content: JSON.stringify({
            pelicula: {
              titulo: film.title,
              titulo_original: film.originalTitle,
              director: film.director,
              duracion_min: film.durationMinutes,
              primera_funcion: film.screeningYear,
              sinopsis: cut(film.synopsis, 400),
            },
            candidatos: candidates.map((c) => ({
              id: String(c.id),
              titulo: c.title,
              titulo_original: c.originalTitle,
              anio: c.year,
              director: c.director,
              duracion_min: c.runtime,
              sinopsis: cut(c.overview, 300),
            })),
          }),
        },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'tmdb_match', strict: true, schema: SCHEMA } },
    })
    const raw = completion.choices[0]?.message?.content
    if (!raw) return null
    const parsed = JSON.parse(raw) as { choice: string; reason: string }
    const id = parsed.choice === 'none' ? null : parseInt(parsed.choice, 10)
    return { choice: Number.isFinite(id) ? id : null, reason: parsed.reason }
  } catch {
    return null
  }
}
