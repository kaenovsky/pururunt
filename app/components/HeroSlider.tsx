'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Poster from './Poster'
import ShareButton from './ShareButton'
import { BADGE_LABEL, type FilmBadge } from '@/lib/film-badges'
import { formatCountry } from '@/lib/country'
import type { Screening } from '@/lib/types'
import DirectorLinks from './DirectorLinks'

export interface HeroFilm {
  movieId: number
  title: string
  poster: string | null
  overview: string | null
  director: string | null
  country: string | null
  duration: number | null
  year: number | null
  badges: FilmBadge[]
  /** Upcoming screenings, soonest first */
  showings: Screening[]
}

const AUTOPLAY_MS = 7000
const MAX_SHOWINGS = 3

function dayLabel(date: string, today: string, tomorrow: string) {
  if (date === today) return 'Hoy'
  if (date === tomorrow) return 'Mañana'
  const wd = new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${Number(date.slice(8, 10))}`
}

/** Featured films, one full-width slide each. Swipeable (scroll-snap), autoplays until touched. */
export default function HeroSlider({ films, today, tomorrow }: { films: HeroFilm[]; today: string; tomorrow: string }) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const goTo = useCallback((i: number) => {
    const el = track.current
    if (!el) return
    const next = (i + films.length) % films.length
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }, [films.length])

  // overflow-x on the track forces overflow-y to auto too; the scaled blurred backdrop
  // would then scroll vertically, hence overflow-y-hidden + overflow-hidden per slide.
  // The visible slide follows the scroll position, so swipes and buttons stay in sync.
  function onScroll() {
    const el = track.current
    if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }

  useEffect(() => {
    if (films.length < 2 || paused) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => goTo(index + 1), AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [films.length, paused, index, goTo])

  if (films.length === 0) return null

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Destacadas"
      className="relative bg-black text-white overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onTouchStart={() => setPaused(true)}
    >
      <div ref={track} onScroll={onScroll} className="flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar">
        {films.map((f, i) => {
          const meta = [
            f.country && formatCountry(f.country),
            f.year,
            f.duration && `${f.duration} min`,
          ].filter(Boolean)
          const extra = f.showings.length - MAX_SHOWINGS
          return (
            <article key={f.movieId} aria-roledescription="slide" aria-label={`${i + 1} de ${films.length}`}
              className="relative w-full shrink-0 snap-center overflow-hidden">
              <div className="absolute inset-0">
                {/* Mobile: the poster itself is the backdrop (light blur), text sits on the bottom fade.
                    sm+: heavy blur behind a separate poster column. */}
                <div className="absolute inset-0 bg-cover bg-[center_30%] opacity-70 blur-[2px] scale-105 sm:bg-center sm:opacity-50 sm:blur-2xl sm:scale-110"
                  style={f.poster ? { backgroundImage: `url(${f.poster})` } : undefined} />
                <div className="absolute inset-0 hidden sm:block bg-linear-to-r from-black via-black/70 to-black/30" />
                <div className="absolute inset-0 bg-linear-to-t from-black via-black/75 to-black/10 sm:from-black/80 sm:via-transparent sm:to-transparent" />
              </div>

              <div className="relative max-w-7xl mx-auto px-4 pt-40 pb-12 sm:pt-10 sm:pb-14 md:pt-16 md:pb-20 flex gap-5 md:gap-10 items-end sm:items-center">
                <Link href={`/film/${f.movieId}`} className="hidden sm:block shrink-0 w-40 md:w-56 rounded-sm overflow-hidden shadow-2xl ring-1 ring-white/10">
                  <Poster src={f.poster} alt={f.title} className="w-full aspect-2/3 object-cover" loading={i === 0 ? 'eager' : 'lazy'} />
                </Link>

                <div className="min-w-0 flex-1">
                  {f.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {f.badges.map((b) => (
                        <span key={b} className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-widest ${
                          b === 'featured' ? 'bg-accent text-white' : 'bg-white/15 text-white'}`}>
                          {BADGE_LABEL[b]}
                        </span>
                      ))}
                    </div>
                  )}

                  <Link href={`/film/${f.movieId}`} className="group">
                    <h2 className="text-3xl sm:text-4xl md:text-6xl font-black leading-[0.95] tracking-tight group-hover:text-amber-200 transition-colors line-clamp-2 sm:line-clamp-3">
                      {f.title}
                    </h2>
                  </Link>

                  {(f.director || meta.length > 0) && (
                    <p className="mt-3 text-xs md:text-sm text-white/70 font-medium line-clamp-2">
                      {f.director && <>Dir. <DirectorLinks director={f.director} className="text-white" /></>}
                      {f.director && meta.length > 0 && ' · '}
                      {meta.join(' · ')}
                    </p>
                  )}

                  {f.overview && (
                    <p className="hidden sm:block mt-4 max-w-2xl text-sm md:text-base text-white/80 font-light leading-relaxed line-clamp-3">
                      {f.overview}
                    </p>
                  )}

                  {f.showings.length > 0 && (
                    <ul className="mt-4 sm:mt-5 flex flex-wrap gap-1.5">
                      {f.showings.slice(0, MAX_SHOWINGS).map((s) => (
                        <li key={s.id} className="min-w-0 max-w-full">
                          <Link href={`/screening/${s.id}`}
                            className="block truncate rounded-md bg-white/10 px-2.5 py-1 text-xs md:text-sm font-medium tabular-nums hover:bg-white hover:text-black transition-colors">
                            {dayLabel(s.date, today, tomorrow)} {s.time.slice(0, 5)} · {s.cinema}
                          </Link>
                        </li>
                      ))}
                      {extra > 0 && (
                        <li className="px-1 py-1 text-xs md:text-sm text-white/60">+{extra} {extra === 1 ? 'función' : 'funciones'}</li>
                      )}
                    </ul>
                  )}

                  <div className="mt-5 sm:mt-6 flex flex-wrap gap-2">
                    <Link href={`/film/${f.movieId}`}
                      className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-amber-200 transition-colors">
                      Ver funciones
                    </Link>
                    <ShareButton variant="light" title={f.title} text={`${f.title} · funciones en foquito.ar`} path={`/film/${f.movieId}`} />
                  </div>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {films.length > 1 && (
        <>
          <button type="button" onClick={() => goTo(index - 1)} aria-label="Anterior"
            className="hidden md:grid absolute left-3 top-1/2 -translate-y-1/2 size-10 place-items-center rounded-full bg-black/40 text-white hover:bg-black/70 transition-colors">
            <ChevronLeft size={20} />
          </button>
          <button type="button" onClick={() => goTo(index + 1)} aria-label="Siguiente"
            className="hidden md:grid absolute right-3 top-1/2 -translate-y-1/2 size-10 place-items-center rounded-full bg-black/40 text-white hover:bg-black/70 transition-colors">
            <ChevronRight size={20} />
          </button>
          <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2">
            {films.map((f, i) => (
              <button key={f.movieId} type="button" onClick={() => goTo(i)} aria-label={`Ir a ${f.title}`} aria-current={i === index}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'}`} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
