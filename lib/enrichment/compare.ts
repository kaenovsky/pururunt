// Shared (client + server) rules for comparing a film against TMDB. Used by the
// one-by-one "Comparar con TMDB" panel and by the bulk enrichment run, so both
// always agree on what counts as empty, equal or a conflict.

import type { TmdbDetails } from '@/lib/scraper/tmdb'
import { normalizeCountries } from '@/lib/country'

export type RowStatus = 'fill' | 'conflict' | 'same' | 'missing'

/** DB columns the comparison can write (keys of the movies row). */
export type CompareColumn =
  | 'title' | 'originalTitle' | 'director' | 'country' | 'durationMinutes' | 'voteAverage'
  | 'originalLanguage' | 'releaseDate' | 'genres' | 'posterUrl' | 'synopsis'

export interface CompareField {
  /** Form input name */
  name: string
  column: CompareColumn
  label: string
  fromTmdb: (d: TmdbDetails) => string | null
  /** Never pre-selected, even when the DB value is empty */
  defaultOff?: boolean
  /** TMDB owns this value, so a differing DB value is updated without review */
  tmdbOwned?: boolean
  /** Left out of bulk runs (too noisy / owned by the cinemas) */
  skipInBulk?: boolean
  image?: boolean
  note?: (d: TmdbDetails, status: RowStatus) => string | undefined
}

export const COMPARE_FIELDS: CompareField[] = [
  {
    name: 'title', column: 'title', label: 'Título', fromTmdb: (d) => d.title, defaultOff: true, skipInBulk: true,
    note: (d) => d.spanish.title === null
      ? 'TMDB no tiene título en español: este es el original'
      : 'Los títulos se guardan como los publica el cine',
  },
  { name: 'originalTitle', column: 'originalTitle', label: 'Título original', fromTmdb: (d) => d.originalTitle },
  { name: 'director', column: 'director', label: 'Director', fromTmdb: (d) => d.director },
  { name: 'country', column: 'country', label: 'País', fromTmdb: (d) => d.country },
  {
    name: 'duration', column: 'durationMinutes', label: 'Duración',
    fromTmdb: (d) => (d.runtime != null ? String(d.runtime) : null),
    note: (_, s) => (s === 'conflict' ? 'Criterio: prima la de TMDB (salvo que sea otra película)' : undefined),
  },
  // The DB stores numeric(3,1) and the input has step=0.1, so round TMDB's 7.012 → 7.0
  {
    name: 'voteAverage', column: 'voteAverage', label: 'Puntaje', tmdbOwned: true,
    fromTmdb: (d) => (d.voteAverage ? Number(d.voteAverage).toFixed(1) : null),
  },
  { name: 'originalLanguage', column: 'originalLanguage', label: 'Idioma original', fromTmdb: (d) => d.originalLanguage },
  { name: 'releaseDate', column: 'releaseDate', label: 'Estreno', fromTmdb: (d) => d.releaseDate },
  { name: 'genres', column: 'genres', label: 'Géneros', fromTmdb: (d) => (d.genres.length ? d.genres.join(', ') : null) },
  {
    name: 'posterUrl', column: 'posterUrl', label: 'Póster', fromTmdb: (d) => d.posterUrl, image: true,
    note: (_, s) => (s === 'conflict' ? 'El cine puede usar el afiche del estreno local' : undefined),
  },
  {
    name: 'synopsis', column: 'synopsis', label: 'Sinopsis', fromTmdb: (d) => d.synopsis,
    note: (d, s) => s === 'missing'
      ? 'TMDB no tiene sinopsis en español'
      : d.spanish.synopsis && d.spanish.synopsis !== 'es-AR' ? `Traducción ${d.spanish.synopsis}` : undefined,
  },
]

export const fieldByColumn = (column: string) => COMPARE_FIELDS.find((f) => f.column === column)

const stripAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Canonical form for equality checks. */
export function normalize(column: CompareColumn, v: string) {
  const t = v.trim()
  if (column === 'durationMinutes' || column === 'voteAverage') return t === '' ? '' : String(Number(t))
  if (column === 'genres') return t.split(',').map((g) => g.trim().toLowerCase()).filter(Boolean).sort().join(',')
  if (column === 'title' || column === 'originalTitle') return stripAccents(t.toLowerCase())
  // "Argentina" and "AR" are the same country
  if (column === 'country') return (normalizeCountries(t) ?? t).toLowerCase()
  return t.toLowerCase()
}

export function classify(column: CompareColumn, current: string, proposed: string): RowStatus {
  if (!proposed.trim()) return 'missing'
  if (normalize(column, current) === normalize(column, proposed)) return 'same'
  return current.trim() ? 'conflict' : 'fill'
}

/** DB value → the string shown in forms/proposals. */
export function columnToString(value: unknown): string {
  if (value == null) return ''
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

/** Proposal/form string → DB value for that column. */
export function stringToColumn(column: CompareColumn, v: string): string | number | string[] | null {
  const t = v.trim()
  if (!t) return null
  if (column === 'durationMinutes') return Number.isFinite(Number(t)) ? Math.round(Number(t)) : null
  if (column === 'genres') return t.split(',').map((g) => g.trim()).filter(Boolean)
  if (column === 'originalLanguage') return t.toLowerCase()
  return t
}

// ── Issues that need a human (shared by the list filters and the bulk run) ──

/** Scraper noise: doubled titles ("X  X C: R-13"), rating suffixes ("C: G"), years ("(1963)") */
export const DIRTY_TITLE_RE = /(\s{2}|\sC:\s*\S+$|\(\d{4}\)\s*$)/

/** Strips scraper noise to get a searchable title, plus the year if it was in the title. */
export function cleanTitle(title: string) {
  const year = title.match(/\((\d{4})\)\s*$/)?.[1]
  const base = title.split(/\s{2,}/)[0].replace(/\s+C:\s*\S+$/, '').replace(/\(\d{4}\)\s*$/, '').trim()
  return { query: base, year }
}
