'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import FilterBar from './FilterBar'
import DaySection from './DaySection'
import DayTabs from './DayTabs'
import HeroSlider, { type HeroFilm } from './HeroSlider'
import ArchiveTeaser, { type ArchiveTeaserData } from './ArchiveTeaser'
import { filmBadges, type FilmBadge } from '@/lib/film-badges'
import type { SearchOption } from './FilmSearch'
import type { Screening, FilmFacts } from '@/lib/types'
import { isScreeningPast, argentinaTodayStr } from '@/lib/screening-time'
import { groupScreeningsByMovieAndDay, type MovieDayGroup } from '@/lib/group-screenings'
import { matchesSearch, normalizeSearch } from '@/lib/search'

interface HomeClientProps {
  initialScreenings: Screening[];
  facts: Record<number, FilmFacts>;
  archive: ArchiveTeaserData;
}

interface GroupedMovies {
  [date: string]: MovieDayGroup[];
}

/** Shorter queries match almost everything: wait for a couple of letters before filtering. */
const MIN_QUERY = 2
const MAX_SUGGESTIONS = 8

/** When nothing is featured, the hero shows this many of the week's premieres. */
const MAX_HERO_PREMIERES = 3

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "Cine Lorca" → "cine-lorca", for the ?cine= URL param. */
const slug = (s: string) => normalizeSearch(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function formatNext(date: string, time: string, today: string) {
  const hhmm = time.slice(0, 5)
  if (date === today) return `hoy ${hhmm}`
  const day = new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${day} ${hhmm}`
}

export default function HomeClient({ initialScreenings, facts, archive }: HomeClientProps) {

  const [screenings] = useState<Screening[]>(initialScreenings)

  const [selectedCinema, setSelectedCinema] = useState<string>('all')
  const [query, setQuery] = useState('')
  /** Film picked from the suggestions: an exact filter, not a text match */
  const [pickedId, setPickedId] = useState<number | null>(null)

  // Screenings from today that already started (+1hr grace) shouldn't clutter the
  // cartelera. The clock is read after mount so the first client render matches the
  // server HTML (ISR-cached, possibly an hour old) and hydration doesn't mismatch.
  const [now, setNow] = useState<number | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- clock read after mount, so hydration matches the ISR HTML
  useEffect(() => setNow(Date.now()), [])

  const upcomingScreenings = useMemo(
    () => now === null ? screenings : screenings.filter(s => !isScreeningPast(s.date, s.time, now)),
    [screenings, now]
  )

  const uniqueCinemas = useMemo(() =>
    [...new Set(upcomingScreenings.map(s => s.cinema))].sort(),
  [upcomingScreenings])

  // ── URL (?q=, ?cine=, ?pelicula=) ──────────────────────────────────────────
  // Read after mount, like the clock: the page is ISR, and useSearchParams would
  // force a client-only render. Written back with replaceState (no history spam).
  const [urlReady, setUrlReady] = useState(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const cine = params.get('cine')
    const cinema = cine && [...new Set(screenings.map(s => s.cinema))].find(c => slug(c) === cine)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value read after mount, so hydration matches the server HTML
    if (cinema) setSelectedCinema(cinema)
    setQuery(params.get('q') ?? '')
    const picked = Number(params.get('pelicula'))
    if (picked && screenings.some(s => s.movie_id === picked)) setPickedId(picked)
    setUrlReady(true)
  }, [screenings])

  useEffect(() => {
    if (!urlReady) return
    const params = new URLSearchParams(window.location.search)
    const set = (k: string, v: string | null) => (v ? params.set(k, v) : params.delete(k))
    set('q', query.trim() || null)
    set('cine', selectedCinema === 'all' ? null : slug(selectedCinema))
    set('pelicula', pickedId ? String(pickedId) : null)
    const search = params.toString()
    const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', url)
    }
  }, [urlReady, query, selectedCinema, pickedId])

  // ── Filtering ──────────────────────────────────────────────────────────────

  const searching = pickedId !== null || normalizeSearch(query).length >= MIN_QUERY
  const matchesFilm = (s: Screening) =>
    pickedId !== null ? s.movie_id === pickedId : !searching || matchesSearch(query, s.title, s.original_title, s.director)
  const matchesCinema = (s: Screening) => selectedCinema === 'all' || s.cinema === selectedCinema

  const filteredScreenings = useMemo(
    () => upcomingScreenings.filter(s => matchesCinema(s) && matchesFilm(s)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [upcomingScreenings, selectedCinema, query, pickedId]
  )

  /** When the search finds nothing in the chosen cinema: the cinemas that do have it. */
  const elsewhere = useMemo(() => {
    if (!searching || selectedCinema === 'all' || filteredScreenings.length > 0) return []
    return [...new Set(upcomingScreenings.filter(matchesFilm).map(s => s.cinema))].sort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, selectedCinema, filteredScreenings, upcomingScreenings, query, pickedId])

  const todayStr = argentinaTodayStr();
  const tomorrowStr = addDays(todayStr, 1);

  // Badges and the spotlight look at the whole cartelera, not the current filters.
  const upcomingByFilm = useMemo(() => {
    const map = new Map<number, Screening[]>()
    for (const s of upcomingScreenings) map.set(s.movie_id, [...(map.get(s.movie_id) ?? []), s])
    return map
  }, [upcomingScreenings])

  const badgesFor = (movieId: number): FilmBadge[] =>
    filmBadges(facts[movieId], upcomingByFilm.get(movieId)?.length ?? 0, todayStr)

  // Featured films with screenings left; without any, the week's premieres.
  const heroFilms: HeroFilm[] = useMemo(() => {
    const all = [...upcomingByFilm].map(([movieId, list]) => {
      const first = list[0]
      const featured = !!facts[movieId]?.featured
      const badges = filmBadges(facts[movieId], list.length, todayStr)
      return {
        movieId, title: first.title, poster: first.poster, overview: first.overview, director: first.director,
        country: first.country, duration: first.duration, year: facts[movieId]?.year ?? null, showings: list,
        featured, badges: (featured ? ['featured', ...badges] : badges) as FilmBadge[],
      }
    })
    const featured = all.filter((f) => f.featured)
    return featured.length > 0 ? featured : all.filter((f) => f.badges.includes('new')).slice(0, MAX_HERO_PREMIERES)
  }, [upcomingByFilm, facts, todayStr])

  // One suggestion per film, soonest next screening first.
  const suggestions: SearchOption[] = useMemo(() => {
    if (normalizeSearch(query).length < MIN_QUERY) return []
    const byFilm = new Map<number, { first: Screening; count: number }>()
    for (const s of upcomingScreenings) {
      if (!matchesCinema(s) || !matchesSearch(query, s.title, s.original_title, s.director)) continue
      const f = byFilm.get(s.movie_id)
      if (!f) byFilm.set(s.movie_id, { first: s, count: 1 })
      else {
        f.count++
        if (`${s.date} ${s.time}` < `${f.first.date} ${f.first.time}`) f.first = s
      }
    }
    return [...byFilm.values()]
      .sort((a, b) => `${a.first.date} ${a.first.time}`.localeCompare(`${b.first.date} ${b.first.time}`))
      .slice(0, MAX_SUGGESTIONS)
      .map(({ first, count }) => ({
        id: first.movie_id,
        title: first.title,
        poster: first.poster,
        subtitle: [
          // The original title helps when it's the one people know ("Love Actually").
          first.original_title && normalizeSearch(first.original_title) !== normalizeSearch(first.title) ? first.original_title : null,
          first.director,
          `próxima: ${formatNext(first.date, first.time, todayStr)}`,
          `${count} ${count === 1 ? 'función' : 'funciones'}`,
        ].filter(Boolean).join(' · '),
      }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upcomingScreenings, selectedCinema, query, todayStr])

  const groupedScreenings: GroupedMovies = useMemo(() => {
    const byDate: Record<string, Screening[]> = {}
    for (const item of filteredScreenings) {
      if (!byDate[item.date]) byDate[item.date] = []
      byDate[item.date].push(item)
    }

    const byDateAndMovie: GroupedMovies = {}
    for (const date of Object.keys(byDate)) {
      byDateAndMovie[date] = groupScreeningsByMovieAndDay(byDate[date])
    }
    return byDateAndMovie
  }, [filteredScreenings])

  const dates = Object.keys(groupedScreenings).sort()
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const day = selectedDay && dates.includes(selectedDay) ? selectedDay : dates[0]

  const formatDate = (dateString: string) => {
    const date = new Date(`${dateString}T12:00:00`)
    return date.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  }

  function onQueryChange(q: string) {
    setQuery(q)
    setPickedId(null)
  }

  function onSuggestionSelect(option: SearchOption) {
    setQuery(option.title)
    setPickedId(Number(option.id))
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">

      {!searching && <HeroSlider films={heroFilms} today={todayStr} tomorrow={tomorrowStr} />}

      <FilterBar
        cinemas={uniqueCinemas}
        selectedCinema={selectedCinema}
        onCinemaChange={setSelectedCinema}
        query={query}
        onQueryChange={onQueryChange}
        suggestions={pickedId === null ? suggestions : []}
        onSuggestionSelect={onSuggestionSelect}
      >
        {!searching && <DayTabs dates={dates} selected={day} onSelect={setSelectedDay} today={todayStr} tomorrow={tomorrowStr} />}
      </FilterBar>

      <main className="max-w-7xl mx-auto px-4 pb-20">
        {dates.length === 0 ? (
          <div className="mt-8">
          <div className="text-center py-20 px-4 border border-dashed border-neutral-200 rounded-lg">
            {!searching ? (
              <p className="text-neutral-400">No hay funciones disponibles.</p>
            ) : elsewhere.length > 0 ? (
              <p className="text-neutral-500">
                En {selectedCinema} no hay, pero está en {elsewhere.join(' y ')}.{' '}
                <button type="button" onClick={() => setSelectedCinema('all')} className="font-medium text-black underline underline-offset-2">
                  Ver en todos los cines
                </button>
              </p>
            ) : (
              <p className="text-neutral-500">
                <span className="font-medium text-black">“{query.trim()}”</span> no está en cartelera.{' '}
                <Link href={`/films?q=${encodeURIComponent(query.trim())}`} className="font-medium text-black underline underline-offset-2">
                  Buscar en el archivo →
                </Link>
              </p>
            )}
          </div>
          </div>
        ) : (
          // While searching, every day with results; otherwise the selected day.
          (searching ? dates : [day]).map((date) => (
            <DaySection
              key={date}
              formattedDate={formatDate(date)}
              movieGroups={groupedScreenings[date]}
              badgesFor={badgesFor}
            />
          ))
        )}

        {!searching && <ArchiveTeaser {...archive} />}
      </main>
    </div>
  )
}
