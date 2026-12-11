'use client'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import type { ArchivedMovie, ArchiveMonth, ArchiveFacets, ArchiveFilters } from '@/lib/types'
import FilmCard from './FilmCard'
import FilmCardSkeleton from './FilmCardSkeleton'
import FilmSearch from '@/app/components/FilmSearch'
import { normalizeSearch } from '@/lib/search'
import { ERA_LABEL, isArchiveEra } from '@/lib/archive-facets'
import { formatCountry } from '@/lib/country'

interface FilmsArchiveClientProps {
  /** Every month of the archive, most recent first */
  months: ArchiveMonth[]
  /** Months that start open */
  initialOpen: string[]
  /** Films of the months that start open, by "YYYY-MM" */
  initialFilms: Record<string, ArchivedMovie[]>
  facets: ArchiveFacets
}

/** URL param (Spanish, user-facing) for each filter. */
const FILTER_PARAMS: Record<keyof ArchiveFilters, string> = { cinema: 'cine', era: 'epoca', country: 'pais', genre: 'genero' }
/** Genres offered in the filter (the most common ones). */
const MAX_GENRES = 14

const GRID_CLASSES = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4'

function monthName(month: string): string {
  const label = new Date(`${month}-15T12:00:00`).toLocaleDateString('es-AR', { month: 'long' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const yearOf = (month: string) => month.slice(0, 4)

/** Shorter queries match half the archive: wait for a couple of letters. */
const MIN_QUERY = 2
const SEARCH_DEBOUNCE_MS = 250

/**
 * Archive search and filters: debounced, and stale requests are aborted so results never
 * arrive out of order. Active with a query of a couple of letters or any filter.
 */
function useArchiveSearch(query: string, filters: ArchiveFilters) {
  const q = normalizeSearch(query)
  const params = new URLSearchParams()
  if (q.length >= MIN_QUERY) params.set('q', q)
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v)
  const key = params.toString()
  const active = key !== ''
  const [results, setResults] = useState<{ key: string; films: ArchivedMovie[]; hasMore: boolean } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/films/archive?${key}`, { signal: controller.signal })
        if (!res.ok) throw new Error('Request failed')
        const data: { films: ArchivedMovie[]; hasMore: boolean } = await res.json()
        setResults({ key, ...data })
        setFailed(false)
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setFailed(true)
      }
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, active])

  return { active, results, loading: active && !failed && results?.key !== key, failed }
}

export default function FilmsArchiveClient({ months, initialOpen, initialFilms, facets }: FilmsArchiveClientProps) {
  const years = [...new Set(months.map((m) => yearOf(m.month)))]
  const [year, setYear] = useState(years[0])
  const [open, setOpen] = useState(() => new Set(initialOpen))
  const [films, setFilms] = useState(initialFilms)
  const [loading, setLoading] = useState<Set<string>>(() => new Set())
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<ArchiveFilters>({})
  const search = useArchiveSearch(query, filters)
  const setFilter = (k: keyof ArchiveFilters, v: string) => setFilters((f) => ({ ...f, [k]: v || undefined }))
  const hasFilters = Object.values(filters).some(Boolean)

  // ?q= and filters (e.g. from the home's "buscar en el archivo"): read after mount, the page is ISR.
  const [urlReady, setUrlReady] = useState(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value read after mount, so hydration matches the server HTML
    setQuery(params.get('q') ?? '')
    const era = params.get(FILTER_PARAMS.era)
    setFilters({
      cinema: params.get(FILTER_PARAMS.cinema) || undefined,
      era: isArchiveEra(era) ? era : undefined,
      country: params.get(FILTER_PARAMS.country) || undefined,
      genre: params.get(FILTER_PARAMS.genre) || undefined,
    })
    setUrlReady(true)
  }, [])
  useEffect(() => {
    if (!urlReady) return
    const params = new URLSearchParams(window.location.search)
    if (query.trim()) params.set('q', query.trim())
    else params.delete('q')
    for (const [k, name] of Object.entries(FILTER_PARAMS)) {
      const v = filters[k as keyof ArchiveFilters]
      if (v) params.set(name, v)
      else params.delete(name)
    }
    const search = params.toString()
    const url = `${window.location.pathname}${search ? `?${search}` : ''}`
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url)
  }, [urlReady, query, filters])

  const update = (set: Set<string>, month: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(month)
    else next.delete(month)
    return next
  }

  async function load(month: string) {
    if (films[month] || loading.has(month)) return
    setLoading((s) => update(s, month, true))
    setFailed((s) => update(s, month, false))
    try {
      const res = await fetch(`/api/films/archive?month=${month}`)
      if (!res.ok) throw new Error('Request failed')
      const data: { films: ArchivedMovie[] } = await res.json()
      setFilms((f) => ({ ...f, [month]: data.films }))
    } catch {
      setFailed((s) => update(s, month, true))
    } finally {
      setLoading((s) => update(s, month, false))
    }
  }

  function toggle(month: string) {
    const opening = !open.has(month)
    setOpen((s) => update(s, month, opening))
    if (opening) load(month)
  }

  function selectYear(y: string) {
    setYear(y)
    // Land on something: open the year's latest month if none of its months is open.
    const yearMonths = months.filter((m) => yearOf(m.month) === y)
    if (yearMonths.length && !yearMonths.some((m) => open.has(m.month))) toggle(yearMonths[0].month)
  }

  if (months.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-10">
        <div className="text-center py-20 border border-dashed border-neutral-200 rounded-lg">
          <p className="text-neutral-400">Todavía no hay películas en el archivo.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <FilmSearch value={query} onChange={setQuery} loading={search.loading} className="mb-4 max-w-md" />

      <div className="flex flex-wrap items-center gap-2 mb-8">
        <FilterSelect label="Cine" value={filters.cinema} onChange={(v) => setFilter('cinema', v)}
          options={facets.cinemas.map((c) => ({ value: c.value, label: c.value, count: c.count }))} />
        <FilterSelect label="Época" value={filters.era} onChange={(v) => setFilter('era', v)}
          options={facets.eras.map((e) => ({ value: e.value, label: ERA_LABEL[e.value], count: e.count }))} />
        <FilterSelect label="País" value={filters.country} onChange={(v) => setFilter('country', v)}
          options={facets.countries.map((c) => ({ value: c.value, label: formatCountry(c.value), count: c.count }))} />
        <FilterSelect label="Género" value={filters.genre} onChange={(v) => setFilter('genre', v)}
          options={facets.genres.slice(0, MAX_GENRES).map((g) => ({ value: g.value, label: g.value, count: g.count }))} />
        {hasFilters && (
          <button type="button" onClick={() => setFilters({})} className="text-sm text-neutral-500 hover:text-black underline underline-offset-2 px-1">
            Limpiar
          </button>
        )}
      </div>

      {search.active ? (
        <SearchResults query={query} {...search} />
      ) : (
        <>
          {years.length > 1 && (
            <div role="tablist" aria-label="Año" className="flex gap-2 mb-6">
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  role="tab"
                  aria-selected={y === year}
                  onClick={() => selectYear(y)}
                  className={`px-4 py-1.5 rounded-full text-sm font-bold tabular-nums transition-colors ${
                    y === year ? 'bg-black text-white' : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200 hover:text-black'
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>
          )}

          <div className="divide-y divide-neutral-100 border-y border-neutral-100">
            {months.filter((m) => yearOf(m.month) === year).map(({ month, count }) => {
              const isOpen = open.has(month)
              const monthFilms = films[month]
              return (
                <section key={month}>
                  <h2>
                    <button
                      type="button"
                      onClick={() => toggle(month)}
                      aria-expanded={isOpen}
                      aria-controls={`month-${month}`}
                      className="w-full flex items-center justify-between gap-4 py-4 text-left group"
                    >
                      <span className="text-sm font-bold uppercase tracking-widest text-neutral-500 group-hover:text-black transition-colors">
                        {monthName(month)}
                      </span>
                      <span className="flex items-center gap-3 text-sm text-neutral-400">
                        <span className="tabular-nums">{count} {count === 1 ? 'película' : 'películas'}</span>
                        <ChevronDown size={18} className={`transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                  </h2>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={`month-${month}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="pb-8 pt-1">
                          {failed.has(month) ? (
                            <div className="text-center py-6">
                              <button type="button" onClick={() => load(month)} className="text-sm text-neutral-500 hover:text-black underline">
                                Error cargando las películas — reintentar
                              </button>
                            </div>
                          ) : (
                            <div className={GRID_CLASSES}>
                              {monthFilms
                                ? monthFilms.map((film) => <FilmCard key={film.id} film={film} />)
                                : Array.from({ length: count }, (_, i) => <FilmCardSkeleton key={i} />)}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

function SearchResults({ query, results, loading, failed }: { query: string } & ReturnType<typeof useArchiveSearch>) {
  if (failed) return <p className="text-sm text-neutral-500 py-6">No pudimos buscar. Probá de nuevo en un rato.</p>
  // First search: skeletons. Later ones keep the previous results on screen (dimmed) until the new ones arrive.
  if (!results) {
    return (
      <div className={GRID_CLASSES}>
        {Array.from({ length: 6 }, (_, i) => <FilmCardSkeleton key={i} />)}
      </div>
    )
  }
  return (
    <div className={`transition-opacity ${loading ? 'opacity-50' : ''}`} aria-busy={loading}>
      <p className="text-sm text-neutral-500 mb-4" aria-live="polite">
        {results.films.length === 0
          ? query.trim()
            ? <>Nada en el archivo para <span className="font-medium text-black">“{query.trim()}”</span>.</>
            : <>Nada en el archivo con esos filtros.</>
          : <>{results.films.length}{results.hasMore ? '+' : ''} {results.films.length === 1 ? 'película' : 'películas'}</>}
      </p>
      {results.films.length > 0 && (
        <div className={GRID_CLASSES}>
          {results.films.map((film) => <FilmCard key={film.id} film={film} />)}
        </div>
      )}
    </div>
  )
}

function FilterSelect({ label, value, options, onChange }: {
  label: string
  value: string | undefined
  options: { value: string; label: string; count: number }[]
  onChange: (value: string) => void
}) {
  return (
    <div className="relative">
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={`appearance-none rounded-full border py-1.5 pl-3.5 pr-8 text-sm cursor-pointer transition-colors focus:outline-none ${
          value ? 'border-black bg-black text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
        }`}
      >
        <option value="">{label}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
      </select>
      <ChevronDown size={14} className={`absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${value ? 'text-white' : 'text-neutral-400'}`} />
    </div>
  )
}
