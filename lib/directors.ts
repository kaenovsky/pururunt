// Directors derived from the films' director field ("A, B" for co-directors).
// Shared (client + server).
import { normalizeSearch } from './search'
import type { ArchivedMovie } from './types'

export function splitDirectors(field: string | null | undefined): string[] {
  return (field ?? '').split(',').map((d) => d.trim()).filter(Boolean)
}

/** "Jean-Luc Godard" → "jean-luc-godard" */
export function directorSlug(name: string): string {
  return normalizeSearch(name).replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
}

export const directorHref = (name: string) => `/director/${directorSlug(name)}`

export interface Director {
  name: string
  slug: string
  /** Most recent first */
  films: ArchivedMovie[]
  /** Films with screenings from today on */
  showing: number
}

/** Groups archived films by director. Recurring directors first, then alphabetical. */
export function buildDirectors(films: ArchivedMovie[]): Director[] {
  const bySlug = new Map<string, Director>()
  for (const film of films) {
    for (const name of splitDirectors(film.director)) {
      const slug = directorSlug(name)
      if (!slug) continue
      const d = bySlug.get(slug) ?? { name, slug, films: [], showing: 0 }
      d.films.push(film)
      if (film.upcoming > 0) d.showing++
      bySlug.set(slug, d)
    }
  }
  return [...bySlug.values()].sort((a, b) => b.films.length - a.films.length || a.name.localeCompare(b.name, 'es'))
}
