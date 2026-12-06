import { getAdminFilmById, getMovieChanges } from '@/lib/admin-db'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import FilmForm from '../FilmForm'
import { updateFilmAction } from '../actions'

const FIELD_LABELS: Record<string, string> = {
  title: 'Título', originalTitle: 'Título original', posterUrl: 'Póster', synopsis: 'Sinopsis',
  rating: 'Calificación', durationMinutes: 'Duración', voteAverage: 'Puntaje', tmdbId: 'TMDB ID',
  director: 'Director', country: 'País', isFeatured: 'Destacada', isEvent: 'Evento', originalLanguage: 'Idioma',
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

  const changes = await getMovieChanges(film.id)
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
