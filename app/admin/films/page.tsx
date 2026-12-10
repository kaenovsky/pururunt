import { getAdminFilms, getFilmIssueCounts, FILM_ISSUES, isFilmIssue, type FilmIssue } from '@/lib/admin-db'
import Link from 'next/link'
import { deleteFilmAction } from './actions'
import { Pencil, Plus, Search, Sparkles, Star } from 'lucide-react'
import DeleteButton from '@/app/admin/components/DeleteButton'
import Poster from '@/app/components/Poster'

const PAGE_SIZE = 25

// Issues that point to a real data problem (red) vs. just missing info (amber).
const SEVERE: FilmIssue[] = ['duplicate', 'dirty_title', 'no_poster']

type Params = { page?: string; search?: string; issue?: string; sort?: string }

export default async function AdminFilmsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams
  const page = Math.max(1, Number(params.page) || 1)
  const search = params.search?.trim() || undefined
  const issue = isFilmIssue(params.issue) ? params.issue : undefined
  const sort = params.sort === 'recent' ? 'recent' : 'title'

  const [{ rows: films, total }, counts] = await Promise.all([
    getAdminFilms({ search, issue, sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    getFilmIssueCounts(),
  ])
  const totalPages = Math.ceil(total / PAGE_SIZE)

  function url(overrides: Partial<Params>) {
    const merged = { search, issue, sort: sort === 'title' ? undefined : sort, ...overrides }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) if (v) qs.set(k, String(v))
    const s = qs.toString()
    return s ? `/admin/films?${s}` : '/admin/films'
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-neutral-900">Films</h1>
        <div className="flex gap-2">
          <Link
            href="/admin/films/runs"
            className="inline-flex items-center gap-2 border border-neutral-300 bg-white text-neutral-800 px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-50 transition-colors"
          >
            <Sparkles size={16} /> Corrida TMDB
          </Link>
          <Link
            href="/admin/films/new"
            className="inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors"
          >
            <Plus size={16} /> Add film
          </Link>
        </div>
      </div>

      {/* Issue filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <Link
          href={url({ issue: undefined, page: undefined })}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
            !issue ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'
          }`}
        >
          Todas <span className="opacity-60">{counts.all}</span>
        </Link>
        {(Object.keys(FILM_ISSUES) as FilmIssue[]).map((key) => {
          const n = counts[key]
          const active = issue === key
          return (
            <Link
              key={key}
              href={url({ issue: active ? undefined : key, page: undefined })}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                active
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : n === 0
                    ? 'bg-white text-neutral-300 border-neutral-200'
                    : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'
              }`}
            >
              {FILM_ISSUES[key].label} <span className={active ? 'opacity-60' : SEVERE.includes(key) && n > 0 ? 'text-red-600' : 'opacity-60'}>{n}</span>
            </Link>
          )
        })}
      </div>

      <form className="mb-4 flex flex-wrap gap-2" method="GET">
        {issue && <input type="hidden" name="issue" value={issue} />}
        <div className="relative max-w-sm w-full">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
          <input name="search" type="search" placeholder="Search films…" defaultValue={search ?? ''} className="form-input pl-9" />
        </div>
        <select name="sort" defaultValue={sort} className="form-input w-auto!">
          <option value="title">A–Z</option>
          <option value="recent">Funciones más recientes</option>
        </select>
        <button type="submit" className="px-4 py-2 bg-neutral-900 text-white rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors">
          Search
        </button>
        {(search || issue || sort !== 'title') && (
          <Link href="/admin/films" className="px-4 py-2 border border-neutral-300 rounded-md text-sm text-neutral-600 hover:bg-neutral-50 transition-colors">
            Clear
          </Link>
        )}
      </form>

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 border-b border-neutral-200">
            <tr>
              <th className="w-14 px-4 py-3" />
              <th className="text-left px-4 py-3 font-semibold text-neutral-600">Title</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600 hidden lg:table-cell">Director</th>
              <th className="text-left px-4 py-3 font-semibold text-neutral-600 hidden md:table-cell">Datos</th>
              <th className="text-right px-4 py-3 font-semibold text-neutral-600 hidden md:table-cell">Funciones</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {films.map((film) => {
              const filled = film.fieldCount - film.missing.length
              const pct = filled / film.fieldCount
              return (
                <tr key={film.id} className="hover:bg-neutral-50 align-top">
                  <td className="px-4 py-2">
                    <Link href={`/admin/films/${film.id}`}>
                      <Poster src={film.posterUrl} alt="" loading="lazy" className="w-10 aspect-2/3 rounded object-cover border border-neutral-200" />
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/films/${film.id}`} className="font-medium text-neutral-900 hover:underline">
                      {film.title}
                    </Link>
                    {film.isEvent && <span className="ml-1.5 text-[10px] uppercase tracking-wide font-bold text-violet-700 bg-violet-50 rounded px-1 py-0.5 align-middle">Evento</span>}
                    {film.isSeries && <span className="ml-1.5 text-[10px] uppercase tracking-wide font-bold text-sky-700 bg-sky-50 rounded px-1 py-0.5 align-middle">Serie</span>}
                    {film.isFeatured && <Star size={12} className="inline ml-1.5 -mt-0.5 text-amber-500 fill-amber-500" aria-label="Destacada" />}
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {[
                        film.originalTitle && film.originalTitle.toLowerCase() !== film.title.toLowerCase() ? film.originalTitle : null,
                        film.releaseDate?.slice(0, 4),
                        film.durationMinutes ? `${film.durationMinutes} min` : null,
                      ].filter(Boolean).join(' · ') || ' '}
                    </p>
                    {film.issues.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {film.issues.map((i) => (
                          <span
                            key={i}
                            className={`px-1.5 py-px rounded text-[10px] font-semibold ${
                              SEVERE.includes(i) ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {FILM_ISSUES[i].label}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-neutral-600 hidden lg:table-cell">{film.director ?? '—'}</td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <div className="flex items-center gap-2" title={film.missing.length ? `Falta: ${film.missing.join(', ')}` : 'Completa'}>
                      <div className="w-16 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct === 1 ? 'bg-green-500' : pct >= 0.7 ? 'bg-amber-400' : 'bg-red-400'}`}
                          style={{ width: `${pct * 100}%` }}
                        />
                      </div>
                      <span className="text-xs text-neutral-500 tabular-nums">{filled}/{film.fieldCount}</span>
                    </div>
                    {film.missing.length > 0 && (
                      <p className="text-[11px] text-neutral-400 mt-1 max-w-48 leading-snug">Falta: {film.missing.join(', ')}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right hidden md:table-cell">
                    <span className="tabular-nums text-neutral-700">{film.screenings}</span>
                    {film.lastScreening && (
                      <p className="text-[11px] text-neutral-400">
                        últ. {new Date(`${film.lastScreening}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: '2-digit' })}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      <Link
                        href={`/admin/films/${film.id}`}
                        className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded transition-colors"
                      >
                        <Pencil size={15} />
                      </Link>
                      <DeleteButton
                        action={deleteFilmAction.bind(null, film.id)}
                        confirm={
                          film.screenings > 0
                            ? `Delete "${film.title}"? Its ${film.screenings} screenings will be deleted too.`
                            : `Delete "${film.title}"?`
                        }
                      />
                    </div>
                  </td>
                </tr>
              )
            })}
            {films.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-neutral-400">
                  {search ? `No films matching "${search}".` : issue ? 'Ninguna película con este problema. 🎉' : 'No films yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-4 text-sm text-neutral-500">
        <span>
          {total} film{total !== 1 ? 's' : ''}
          {search ? ` matching "${search}"` : ''}
          {issue ? ` · ${FILM_ISSUES[issue].label.toLowerCase()}` : ''}
          {totalPages > 1 ? ` — page ${page} of ${totalPages}` : ''}
        </span>
        {totalPages > 1 && (
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={url({ page: String(page - 1) })} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link href={url({ page: String(page + 1) })} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                Next
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
