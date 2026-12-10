import { getScreenings, getScreeningsCount, getCinemas, getMovies, getMovieById } from '@/lib/db'
import Link from 'next/link'
import { deleteScreeningAction, reassignMovieAction } from './actions'
import { Pencil, Plus, Search, X } from 'lucide-react'
import DeleteButton from '@/app/admin/components/DeleteButton'

const PAGE_SIZE = 30
const WHEN = { upcoming: 'Próximas', past: 'Pasadas', all: 'Todas' } as const
type When = keyof typeof WHEN

type Params = { page?: string; q?: string; cinema?: string; when?: string; film?: string }

export default async function AdminScreeningsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const offset = (page - 1) * PAGE_SIZE
  const q = params.q?.trim() || undefined
  const cinemaId = Number(params.cinema) || undefined
  const movieId = Number(params.film) || undefined
  const when: When = params.when && params.when in WHEN ? (params.when as When) : 'upcoming'

  const filters = {
    search: q,
    cinemaId,
    movieId,
    includePast: when !== 'upcoming',
    pastOnly: when === 'past',
  }

  const [screenings, total, cinemas, movies, film] = await Promise.all([
    getScreenings({ ...filters, order: when === 'upcoming' ? 'asc' : 'desc', limit: PAGE_SIZE, offset }),
    getScreeningsCount(filters),
    getCinemas(),
    getMovies(),
    movieId ? getMovieById(movieId) : null,
  ])
  const totalPages = Math.ceil(total / PAGE_SIZE)

  const fmt = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', {
      weekday: 'short', day: 'numeric', month: 'short', year: '2-digit',
    })

  /** Current filters with some overrides; empty values are dropped. */
  function url(over: Partial<Params>) {
    const merged: Params = { q, cinema: params.cinema, when: when === 'upcoming' ? undefined : when, film: params.film, ...over }
    const qs = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]).toString()
    return qs ? `/admin/screenings?${qs}` : '/admin/screenings'
  }
  const pageUrl = (p: number) => url({ page: p > 1 ? String(p) : undefined })

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-neutral-900">Screenings</h1>
        <Link
          href={movieId ? `/admin/screenings/new?film=${movieId}` : '/admin/screenings/new'}
          className="inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors"
        >
          <Plus size={16} /> Add screening
        </Link>
      </div>

      <details className="mb-6 bg-white rounded-xl border border-neutral-200">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-neutral-700">
          Reassign movie in bulk
        </summary>
        <form action={reassignMovieAction} className="p-4 pt-0 grid grid-cols-1 sm:grid-cols-4 gap-3 sm:items-end">
          <div>
            <label className="form-label" htmlFor="cinemaId">Cinema</label>
            <select id="cinemaId" name="cinemaId" required defaultValue="" className="form-input">
              <option value="" disabled>Select…</option>
              {cinemas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="fromMovieId">From film</label>
            <select id="fromMovieId" name="fromMovieId" required defaultValue="" className="form-input">
              <option value="" disabled>Select…</option>
              {movies.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="toMovieId">To film</label>
            <select id="toMovieId" name="toMovieId" required defaultValue="" className="form-input">
              <option value="" disabled>Select…</option>
              {movies.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </div>
          <button
            type="submit"
            className="bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors"
          >
            Reassign all screenings
          </button>
        </form>
      </details>

      <form className="mb-4 flex flex-wrap gap-2" method="GET">
        {params.film && <input type="hidden" name="film" value={params.film} />}
        <div className="relative flex-1 min-w-56">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input name="q" type="search" placeholder="Buscar por película o cine…" defaultValue={q ?? ''} className="form-input pl-9" />
        </div>
        <select name="cinema" defaultValue={params.cinema ?? ''} className="form-input w-auto">
          <option value="">Todos los cines</option>
          {cinemas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="when" defaultValue={when} className="form-input w-auto">
          {Object.entries(WHEN).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <button type="submit" className="bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors">
          Buscar
        </button>
      </form>

      {film && (
        <div className="mb-4 inline-flex items-center gap-2 text-sm bg-neutral-100 rounded-full pl-3 pr-1 py-1">
          <span className="text-neutral-500">Película:</span>
          <Link href={`/admin/films/${film.id}`} className="font-medium text-neutral-900 hover:underline">{film.title}</Link>
          <Link href={url({ film: undefined })} aria-label="Quitar filtro de película" className="p-1 rounded-full hover:bg-neutral-200 text-neutral-500">
            <X size={14} />
          </Link>
        </div>
      )}

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 border-b border-neutral-200">
            <tr>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600">Film</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600">Cinema</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600">Date</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600">Time</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600 hidden md:table-cell">Format</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {screenings.map((s) => (
              <tr key={s.id} className="hover:bg-neutral-50">
                <td className="px-4 py-3 font-medium text-neutral-900 max-w-[200px] truncate">
                  <Link href={url({ film: String(s.movie_id), page: undefined })} className="hover:underline" title="Ver todas las funciones de esta película">{s.title}</Link>
                </td>
                <td className="px-4 py-3 text-neutral-600">{s.cinema}</td>
                <td className="px-4 py-3 text-neutral-600 whitespace-nowrap">{fmt(s.date)}</td>
                <td className="px-4 py-3 text-neutral-600">{s.time}</td>
                <td className="px-4 py-3 text-neutral-500 hidden md:table-cell">{s.format ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 justify-end">
                    <Link
                      href={`/admin/screenings/${s.id}`}
                      className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded transition-colors"
                    >
                      <Pencil size={15} />
                    </Link>
                    <DeleteButton
                      action={deleteScreeningAction.bind(null, s.id)}
                      confirm={`Delete screening of "${s.title}" on ${s.date}?`}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {screenings.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-neutral-400">{q || cinemaId || movieId ? 'Ninguna función coincide con los filtros.' : 'No hay funciones.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-4 text-sm text-neutral-500">
        <span>{total} screening{total !== 1 ? 's' : ''}{totalPages > 1 ? ` — page ${page} of ${totalPages}` : ''}</span>
        {totalPages > 1 && (
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={pageUrl(page - 1)} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link href={pageUrl(page + 1)} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                Next
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
