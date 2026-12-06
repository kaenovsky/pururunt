// Automatic decisions for TMDB proposals, agreed with the editor on 2026-12-05.
// Only applied once the TMDB match itself is trusted (see match.ts).
//
//   fill (empty field)  → TMDB
//   duration            → TMDB
//   director            → TMDB, except transliterations: keep the Latin spelling we have
//   country             → stored as ISO codes; same country in another format is just normalized
//   original title      → TMDB (old scrapers stored English titles)
//   poster              → keep ours if it's already TMDB or our own upload; replace external ones
//   synopsis            → TMDB (Spanish only; fetchTmdbDetails never returns other languages)
//   anything else       → TMDB

import { isStablePosterUrl } from '@/lib/poster-url'
import { normalizeCountries } from '@/lib/country'
import { samePerson, isLatin } from './names'
import type { TmdbDetails } from '@/lib/scraper/tmdb'
import type { CompareColumn } from './compare'

export interface Decision {
  status: 'accepted' | 'rejected' | 'pending'
  reason: string
  /** Value to write instead of TMDB's raw one (e.g. a cleaned-up list) */
  value?: string
}

const names = (s: string) => s.split(',').map((n) => n.trim()).filter(Boolean)

export function decide(
  kind: 'fill' | 'conflict',
  column: CompareColumn,
  current: string,
  proposed: string,
  d: TmdbDetails,
): Decision {
  if (column === 'director') return decideDirector(kind, current, proposed, d)
  if (column === 'country') return decideCountry(kind, current, proposed, d)

  if (kind === 'fill') return { status: 'accepted', reason: 'Campo vacío: se completa con TMDB' }

  switch (column) {
    case 'durationMinutes':
      return { status: 'accepted', reason: 'Regla: la duración de TMDB prima' }
    case 'originalTitle':
      return { status: 'accepted', reason: 'Regla: el título original de TMDB prima' }
    case 'synopsis':
      return { status: 'accepted', reason: 'Regla: la sinopsis de TMDB prima' }
    case 'voteAverage':
      return { status: 'accepted', reason: 'El puntaje lo define TMDB' }
    case 'posterUrl':
      if (/^https:\/\/image\.tmdb\.org\//.test(current)) return { status: 'rejected', reason: 'Ya tiene un afiche de TMDB' }
      if (isStablePosterUrl(current)) return { status: 'rejected', reason: 'Tiene un póster propio subido a foquito' }
      return { status: 'accepted', reason: 'Reemplaza un póster externo que puede dejar de funcionar' }
    default:
      return { status: 'accepted', reason: 'Regla: TMDB prima' }
  }
}

function decideDirector(kind: 'fill' | 'conflict', current: string, proposed: string, d: TmdbDetails): Decision {
  const latin = names(proposed).filter(isLatin)
  const dropped = names(proposed).length - latin.length

  if (kind === 'fill') {
    if (!latin.length) return { status: 'rejected', reason: 'TMDB solo lo tiene en otra escritura' }
    return dropped
      ? { status: 'accepted', reason: 'Campo vacío: se completa con TMDB (sin los nombres en otra escritura)', value: latin.join(', ') }
      : { status: 'accepted', reason: 'Campo vacío: se completa con TMDB' }
  }

  // Ours is in another script and TMDB gives a Latin alias → take it.
  if (!names(current).every(isLatin) && latin.length) {
    return { status: 'accepted', reason: 'Pasa el nombre a alfabeto latino', value: latin.join(', ') }
  }
  // TMDB's spelling is a transliteration of a non-Latin name: ours is usually the established one.
  if (d.directorTransliterated) return { status: 'rejected', reason: 'Se mantiene la grafía de la base (TMDB lo tiene en otra escritura)' }

  const cur = names(current)
  const adds = latin.filter((t) => !cur.some((c) => samePerson(c, t)))
  if (adds.length && cur.every((c) => latin.some((t) => samePerson(c, t)))) {
    return { status: 'accepted', reason: `Suma ${adds.length > 1 ? 'codirectores' : 'codirector/a'}: ${adds.join(', ')}`, value: latin.join(', ') }
  }
  return { status: 'accepted', reason: 'Corrige la grafía según TMDB', value: latin.join(', ') }
}

function decideCountry(kind: 'fill' | 'conflict', current: string, proposed: string, d: TmdbDetails): Decision {
  const tmdb = normalizeCountries(proposed)
  if (!tmdb) return { status: 'rejected', reason: 'País de TMDB no reconocido' }
  if (kind === 'fill') return { status: 'accepted', reason: 'Campo vacío: se completa con TMDB', value: tmdb }

  const ours = normalizeCountries(current)
  if (ours === tmdb) return { status: 'accepted', reason: 'Mismo país: se guarda como código', value: tmdb }
  // Ours is one of the co-producing countries TMDB lists (e.g. "Irán" for an IR/FR film) → keep ours.
  if (ours && ours.split(', ').every((c) => d.countries.includes(c))) {
    return ours === current
      ? { status: 'rejected', reason: 'El país de la base es uno de los coproductores según TMDB' }
      : { status: 'accepted', reason: 'Se mantiene el país de la base, como código', value: ours }
  }
  // Ours lists more countries (co-production) and includes TMDB's → keep ours, normalized.
  if (ours && tmdb.split(', ').every((c) => ours.split(', ').includes(c))) {
    return ours === current
      ? { status: 'rejected', reason: 'La base ya tiene ese país (y más)' }
      : { status: 'accepted', reason: 'Mismo país: se guarda como código', value: ours }
  }
  return { status: 'accepted', reason: 'Regla: TMDB prima' }
}
