import type { FilmFacts } from './types'

export type FilmBadge = 'featured' | 'new' | 'single' | 'classic'

export const BADGE_LABEL: Record<FilmBadge, string> = {
  featured: 'Destacada',
  new: 'Estreno',
  single: 'Única función',
  classic: 'Clásico',
}

/** A film counts as new during the week of its first screening. */
const NEW_DAYS = 7
/** Old enough to be a classic. */
const CLASSIC_YEARS = 25

function daysBetween(from: string, to: string) {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
}

/**
 * Badges for a film in the cartelera, most relevant first. `upcoming` is how many
 * screenings it has left. Sources only list a week ahead, so "last screenings" isn't
 * knowable; a single screening is.
 */
export function filmBadges(facts: FilmFacts | undefined, upcoming: number, today: string): FilmBadge[] {
  const out: FilmBadge[] = []
  if (facts && daysBetween(facts.firstDate, today) < NEW_DAYS) out.push('new')
  if (upcoming === 1) out.push('single')
  if (facts?.year && Number(today.slice(0, 4)) - facts.year >= CLASSIC_YEARS) out.push('classic')
  return out
}
