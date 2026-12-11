import { splitDirectors } from './directors'
import type { ArchivedMovie, ArchiveEra, ArchiveFacets } from './types'

export const ERA_LABEL: Record<ArchiveEra, string> = {
  recent: 'Recientes (2020+)',
  '2000s': '2000–2019',
  classic: 'Clásicos (antes de 2000)',
}

export const isArchiveEra = (v: string | null | undefined): v is ArchiveEra => !!v && v in ERA_LABEL

export function eraOf(year: number | null): ArchiveEra | null {
  if (!year) return null
  return year >= 2020 ? 'recent' : year >= 2000 ? '2000s' : 'classic'
}

function tally(values: string[]) {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'es'))
}

/** Filter options and headline numbers for the archive, from every archived film. */
export function computeFacets(films: ArchivedMovie[]): ArchiveFacets {
  const countries = films.flatMap((f) => (f.country ?? '').split(',').map((c) => c.trim()).filter(Boolean))
  return {
    total: films.length,
    directors: new Set(films.flatMap((f) => splitDirectors(f.director).map((d) => d.toLowerCase()))).size,
    since: films.reduce<string | null>((min, f) => (!min || f.firstScreeningDate < min ? f.firstScreeningDate : min), null),
    cinemas: tally(films.flatMap((f) => f.cinemas)),
    eras: (Object.keys(ERA_LABEL) as ArchiveEra[])
      .map((value) => ({ value, count: films.filter((f) => eraOf(f.year) === value).length }))
      .filter((e) => e.count > 0),
    countries: tally(countries),
    genres: tally(films.flatMap((f) => f.genres ?? [])),
  }
}
