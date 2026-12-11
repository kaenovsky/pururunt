import { getMovieById, getScreenings } from '@/lib/db'
import { isScreeningPast } from '@/lib/screening-time'
import { Clock, Star, Calendar, MapPin, ArrowLeft } from 'lucide-react'
import Navbar from '@/app/components/Navbar'
import Footer from '@/app/components/Footer'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Poster from '@/app/components/Poster'
import { formatCountry } from '@/lib/country'
import { parseId } from '@/lib/api-response'
import type { Metadata } from 'next'
import { baseOpenGraph, clip } from '@/lib/site'
import DirectorLinks from '@/app/components/DirectorLinks'
import MissedIt from '@/app/components/MissedIt'

export const revalidate = 3600

// Nothing prerendered at build: each id is rendered on its first visit and then cached
// for an hour (ISR). Without this, a dynamic route renders — and queries the DB — on every request.
export async function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const numId = parseId((await params).id)
  const movie = numId === null ? null : await getMovieById(numId) // cached: the page reuses it
  if (!movie) return {}
  const title = `${movie.title} · foquito.ar`
  const credits = [movie.director, movie.country && formatCountry(movie.country)].filter(Boolean).join(' · ')
  const description = clip([credits, movie.overview].filter(Boolean).join('. ')) || 'Funciones en los cines chiquitos de Buenos Aires.'
  const url = `/film/${movie.id}`
  // Images come from ./opengraph-image.tsx (Next adds og:image and twitter:image).
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { ...baseOpenGraph, title, description, url, type: 'video.movie' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function MoviePage({ params }: { params: Promise<{ id: string }> }) {
  const numId = parseId((await params).id)
  if (numId === null) notFound()

  const [movie, allScreenings] = await Promise.all([
    getMovieById(numId),
    getScreenings({ movieId: numId, includePast: true })
  ])

  if (!movie) notFound()

  const screenings = allScreenings.filter((s) => !isScreeningPast(s.date, s.time))
  const pastScreenings = allScreenings.filter((s) => isScreeningPast(s.date, s.time))
  const past = pastByCinema(pastScreenings)
  const pastDates = pastScreenings.map((s) => s.date).sort()

  const formatDate = (dateString: string) => {
    const date = new Date(`${dateString}T12:00:00`)
    return date.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 py-8 md:py-12">
        <Link 
          href="/" 
          className="inline-flex items-center gap-2 text-sm text-neutral-500 hover:text-black mb-8 transition-colors group"
        >
          <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
          Ir a la cartelera
        </Link>

        <div className="flex flex-col md:flex-row gap-10">
          
          <aside className="w-full md:w-64 shrink-0 mx-auto md:mx-0">
            <div className="sticky top-24">
              <div className="relative aspect-2/3 rounded-sm overflow-hidden shadow-2xl bg-neutral-100">
                <Poster src={movie.poster} alt={movie.title} className="w-full h-full object-cover" />
              </div>
              
              <div className="mt-6 flex flex-col gap-3 text-sm text-neutral-600">
                {movie.vote_average && (
                  <div className="flex items-center gap-2">
                    <Star size={16} className="text-yellow-500 fill-yellow-500" />
                    <span className="font-bold text-black">{Number(movie.vote_average).toFixed(1)}</span>
                    <span>en TMDB</span>
                  </div>
                )}
                {movie.duration && (
                  <div className="flex items-center gap-2">
                    <Clock size={16} /> {movie.duration} min
                  </div>
                )}
              </div>
            </div>
          </aside>

          <article className="flex-1">
            <h1 className="text-4xl md:text-5xl font-serif-display font-bold leading-tight mb-6 text-black">
              {movie.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm text-neutral-600 mb-8 font-medium">
                {movie.is_event && (
                  <span className="text-xs uppercase tracking-widest font-bold text-violet-700 bg-violet-50 rounded px-2 py-1">Evento</span>
                )}
                {movie.is_series && (
                  <span className="text-xs uppercase tracking-widest font-bold text-sky-700 bg-sky-50 rounded px-2 py-1">Serie</span>
                )}
                {!movie.is_event && movie.director && (
                <span className="flex items-center gap-1">
                    <span className="text-neutral-400 font-normal">Dir.</span> 
                    <span className="text-black border-b border-neutral-200 pb-0.5"><DirectorLinks director={movie.director} /></span>
                </span>
                )}
        
                {!movie.is_event && movie.country && (
                <>
                    <span className="text-neutral-300">•</span>
                    <span>{formatCountry(movie.country)}</span>
                </>
                )}

                {!movie.is_event && movie.duration && (
                <>
                    <span className="text-neutral-300">•</span>
                    <span>{movie.duration} min</span>
                </>
                )}
            </div>

            {movie.overview && (
              <p className="text-lg leading-relaxed text-neutral-700 font-serif-display mb-12 max-w-2xl">
                {movie.overview}
              </p>
            )}

            {screenings.length > 0 && (
              <h3 className="text-sm font-bold uppercase tracking-widest text-neutral-400 mb-6 border-b border-neutral-100 pb-2">
                Próximas funciones
              </h3>
            )}

            {screenings.length === 0 ? (
              pastDates.length > 0 ? (
                <MissedIt
                  title={movie.title}
                  tmdbId={movie.tmdb_id}
                  isEvent={movie.is_event}
                  isSeries={movie.is_series}
                  cinemas={[...new Set(past.map((c) => c.cinema))].reverse()}
                  firstDate={pastDates[0]}
                  lastDate={pastDates[pastDates.length - 1]}
                />
              ) : (
                <p className="text-neutral-500 italic">No hay funciones programadas próximamente.</p>
              )
            ) : (
              <div className="grid gap-4">
                {screenings.map((s) => (
                  <Link 
                    key={s.id} 
                    href={`/screening/${s.id}`}
                    className="group block border border-neutral-200 rounded-lg p-4 hover:border-black transition-colors bg-neutral-50/50 hover:bg-white"
                  >
                    <div className="flex items-center justify-between">
                      
                      <div className="flex items-center gap-6">
                        <div className="text-center w-16 leading-tight">
                          <span className="block text-xs font-bold uppercase text-neutral-400">
                            {formatDate(s.date).split(' ')[0]}
                          </span>
                          <span className="block text-2xl font-bold text-black">
                            {s.date.split('-')[2]}
                          </span>
                        </div>
                        
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-bold text-lg text-neutral-900">{s.time} hs</span>
                            {s.format && (
                              <span className="text-[10px] uppercase border border-neutral-200 px-1.5 rounded text-neutral-500">
                                {s.format}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-sm text-neutral-600">
                            <MapPin size={14} />
                            <span className={s.cinema.toLowerCase()}>
                              {s.cinema}
                            </span>
                            {s.room && <span className="text-neutral-400"></span>}
                          </div>
                        </div>
                      </div>

                      <div className="text-neutral-300 group-hover:text-black transition-colors">
                        <Calendar size={20} />
                      </div>

                    </div>
                  </Link>
                ))}
              </div>
            )}

            {past.length > 0 && (
              <section className="mt-12">
                <h3 className="text-sm font-bold uppercase tracking-widest text-neutral-400 mb-4 border-b border-neutral-100 pb-2">
                  Se proyectó en
                </h3>
                <ul className="space-y-4">
                  {past.map((c) => (
                    <li key={c.cinema}>
                      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="font-bold text-neutral-900">{c.cinema}</span>
                        <span className="text-neutral-500">
                          {c.count} {c.count === 1 ? 'función' : 'funciones'} · {c.range}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.days.map((d) => (
                          <span key={d} className="text-xs text-neutral-500 bg-neutral-100 rounded px-1.5 py-0.5">
                            {shortDate(d)}
                          </span>
                        ))}
                        {c.moreDays > 0 && (
                          <span className="text-xs text-neutral-400 px-1 py-0.5">y {c.moreDays} días más</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        </div>
      </main>
      <Footer />
    </div>
  )
}

const MAX_DAYS = 8
const thisYear = new Date().getFullYear()

/** "14 nov", plus the year when it isn't the current one */
function shortDate(date: string) {
  const d = new Date(`${date}T12:00:00`)
  return d.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== thisYear && { year: 'numeric' }),
  })
}

/** Past screenings summarized per cinema: count, date range and the most recent days. Most recent cinema first. */
function pastByCinema(list: { cinema: string; date: string }[]) {
  const groups = new Map<string, string[]>()
  for (const s of list) groups.set(s.cinema, [...(groups.get(s.cinema) ?? []), s.date])
  return [...groups.entries()]
    .map(([cinema, dates]) => {
      const days = [...new Set(dates)].sort().reverse()
      const first = days[days.length - 1]
      const last = days[0]
      return {
        cinema,
        count: dates.length,
        last,
        range: first === last ? shortDate(last) : `del ${shortDate(first)} al ${shortDate(last)}`,
        days: days.slice(0, MAX_DAYS),
        moreDays: Math.max(0, days.length - MAX_DAYS),
      }
    })
    .sort((a, b) => b.last.localeCompare(a.last))
}
