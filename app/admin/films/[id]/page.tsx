import { getAdminFilmById, getMovieChanges, getFilmScreeningsByCinema } from '@/lib/admin-db'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import FilmForm from '../FilmForm'
import { updateFilmAction } from '../actions'

const FIELD_LABELS: Record<string, string> = {
  title: 'Título', originalTitle: 'Título original', posterUrl: 'Póster', synopsis: 'Sinopsis',
  rating: 'Calificación', durationMinutes: 'Duración', voteAverage: 'Puntaje', tmdbId: 'TMDB ID',
  director: 'Director', country: 'País', isFeatured: 'Destacada', isEvent: 'Evento', isSeries: 'Serie', originalLanguage: 'Idioma',
  releaseDate: 'Estreno', genres: 'Géneros',
}
const SOURCE_LABELS: Record<string, string> = { manual: 'manual', tmdb_run: 'corrida TMDB', merge: 'fusión', revert: 'deshacer' }

function show(v: unknown) {
  if (v == null || v === '') return '—'
  if (Array.isArray(v)) return v.join(', ')
  const s = String(v)
  return s.length > 60 ? `${s.slice(0, 60)}…` : s
}

export default async function EditFilmPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const film = await getAdminFilmById(Number(id))
  if (!film) notFound()

  const [changes, byCinema] = await Promise.all([getMovieChanges(film.id), getFilmScreeningsByCinema(film.id)])
  const totalScreenings = byCinema.reduce((n, c) => n + c.total, 0)
  const action = updateFilmAction.bind(null, film.id)

  return (
    <div>
      <div className="flex items-center justify-between mb-8 max-w-3xl">
        <h1 className="text-2xl font-bold text-neutral-900">Edit film</h1>
        <Link href={`/film/${film.id}`} target="_blank"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
          Ver en el sitio <ExternalLink size={13} />
        </Link>
      </div>

      <FilmForm film={film} action={action} />

      <section className="mt-12 max-w-3xl">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-sm font-semibold text-neutral-700">
            Funciones {totalScreenings > 0 && <span className="font-normal text-neutral-400">({totalScreenings})</span>}
          </h2>
          {totalScreenings > 0 && (
            <Link href={`/admin/screenings?film=${film.id}&when=all`} className="text-sm text-neutral-500 hover:text-neutral-900">
              Ver todas →
            </Link>
          )}
        </div>
        {byCinema.length === 0 ? (
          <p className="text-sm text-neutral-400">Sin funciones asociadas.</p>
        ) : (
          <div className="bg-white rounded-xl border border-neutral-200 divide-y divide-neutral-100">
            {byCinema.map((c) => (
              <Link
                key={c.cinemaId}
                href={`/admin/screenings?film=${film.id}&cinema=${c.cinemaId}&when=all`}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-neutral-50"
              >
                <span className="font-medium text-neutral-900">{c.cinema}</span>
                <span className="text-neutral-500">
                  {c.total} {c.total === 1 ? 'función' : 'funciones'} · {c.first === c.last ? shortDate(c.first) : `${shortDate(c.first)} – ${shortDate(c.last)}`}
                </span>
                {c.upcoming > 0 && (
                  <span className="text-xs font-medium text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">{c.upcoming} próximas</span>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mt-12 max-w-3xl">
        <h2 className="text-sm font-semibold text-neutral-700 mb-3">Historial de cambios</h2>
        {changes.length === 0 ? (
          <p className="text-sm text-neutral-400">Sin cambios registrados todavía.</p>
        ) : (
          <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-neutral-50 text-neutral-500">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Fecha</th>
                  <th className="text-left px-3 py-2 font-semibold">Campo</th>
                  <th className="text-left px-3 py-2 font-semibold">Antes</th>
                  <th className="text-left px-3 py-2 font-semibold">Después</th>
                  <th className="text-left px-3 py-2 font-semibold">Origen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {changes.map((c) => (
                  <tr key={c.id} className={c.revertedAt ? 'opacity-50 line-through' : ''}>
                    <td className="px-3 py-2 whitespace-nowrap text-neutral-500">
                      {c.createdAt.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}
                    </td>
                    <td className="px-3 py-2 font-medium">{FIELD_LABELS[c.field] ?? c.field}</td>
                    <td className="px-3 py-2 text-neutral-500 break-words max-w-48">{show(c.oldValue)}</td>
                    <td className="px-3 py-2 break-words max-w-48">{show(c.newValue)}</td>
                    <td className="px-3 py-2 text-neutral-500">{SOURCE_LABELS[c.source] ?? c.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

const shortDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })
