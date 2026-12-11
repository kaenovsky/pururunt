'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import Poster from '@/app/components/Poster'
import FilmSearch from '@/app/components/FilmSearch'
import { matchesSearch, normalizeSearch } from '@/lib/search'

export interface DirectorSummary {
  name: string
  slug: string
  count: number
  /** Films of theirs in the cartelera now */
  showing: number
  posters: { title: string; poster: string | null }[]
  years: number[]
  /** Their films' titles and original titles, so searching a film finds its director */
  titles: string
}

/** Directors with at least this many films get a card with their posters. */
const RECURRING = 2

export default function DirectorsClient({ directors }: { directors: DirectorSummary[] }) {
  const [query, setQuery] = useState('')
  const shown = useMemo(() => directors.filter((d) => matchesSearch(query, d.name) || matchesSearch(query, d.titles)), [directors, query])
  const recurring = shown.filter((d) => d.count >= RECURRING)
  const rest = shown.filter((d) => d.count < RECURRING).sort((a, b) => a.name.localeCompare(b.name, 'es'))

  // Alphabetical sections by first letter (accents folded).
  const byLetter = useMemo(() => {
    const groups = new Map<string, DirectorSummary[]>()
    for (const d of rest) {
      const letter = normalizeSearch(d.name).charAt(0).toUpperCase() || '#'
      groups.set(letter, [...(groups.get(letter) ?? []), d])
    }
    return [...groups]
  }, [rest])

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <FilmSearch value={query} onChange={setQuery} placeholder="Buscar director o película" label="Buscar directores" className="mb-10 max-w-md" />

      {shown.length === 0 && <p className="text-sm text-neutral-500">Nadie con ese nombre.</p>}

      {recurring.length > 0 && (
        <section className="mb-14">
          <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-5">Recurrentes</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {recurring.map((d) => (
              <li key={d.slug}>
                <Link href={`/director/${d.slug}`} className="group flex items-center gap-5 rounded-lg border border-neutral-200 p-4 hover:border-black transition-colors">
                  <div className="relative h-24 w-24 shrink-0">
                    {d.posters.map((p, i) => (
                      <div key={i} className="absolute top-0 w-16 aspect-2/3 rounded-sm overflow-hidden shadow-md ring-1 ring-white bg-neutral-100"
                        style={{ left: `${i * 14}px`, transform: `rotate(${(i - 1) * 5}deg)`, zIndex: 3 - i }}>
                        <Poster src={p.poster} alt={p.title} loading="lazy" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-black leading-tight group-hover:underline">{d.name}</p>
                    <p className="mt-1 text-xs text-neutral-500">
                      {d.count} películas{d.years.length > 1 && ` · ${d.years[0]}–${d.years[d.years.length - 1]}`}
                    </p>
                    {d.showing > 0 && <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-accent">En cartelera</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {byLetter.length > 0 && (
        <section>
          <h2 className="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-5">Todos</h2>
          <div className="columns-1 sm:columns-2 lg:columns-3 gap-10">
            {byLetter.map(([letter, list]) => (
              <div key={letter} className="break-inside-avoid mb-6">
                <p className="text-sm font-black text-neutral-300 mb-1">{letter}</p>
                <ul>
                  {list.map((d) => (
                    <li key={d.slug}>
                      <Link href={`/director/${d.slug}`} className="flex items-baseline gap-2 py-1 text-sm text-neutral-800 hover:text-black hover:underline underline-offset-2">
                        {d.name}
                        {d.years[0] && <span className="text-xs text-neutral-400 tabular-nums">{d.years[0]}</span>}
                        {d.showing > 0 && <span className="size-1.5 rounded-full bg-accent self-center" aria-label="En cartelera" title="En cartelera" />}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
