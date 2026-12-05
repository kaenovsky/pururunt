'use client'
import type { Movie } from '@/lib/types'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { lookupTmdbAction, type TmdbLookup } from '../scrapers/actions'

interface FilmFormProps {
  film?: Movie
  action: (formData: FormData) => Promise<void>
}

export default function FilmForm({ film, action }: FilmFormProps) {
  const v = (field: keyof Movie) => film?.[field] ?? ''

  const formRef = useRef<HTMLFormElement>(null)
  const [tmdbIdText, setTmdbIdText] = useState(film?.tmdb_id != null ? String(film.tmdb_id) : '')
  const [poster, setPoster] = useState((film?.poster as string) ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lookup, setLookup] = useState<(TmdbLookup & { id: number }) | null>(null)

  const validTmdbId = /^\d+$/.test(tmdbIdText.trim())
  const lookupIsCurrent = lookup != null && String(lookup.id) === tmdbIdText.trim()

  // Inputs stay uncontrolled (defaultValue + FormData on submit); autofill writes their
  // DOM values directly.
  function setField(name: string, value: string) {
    const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null
    if (el) el.value = value
  }

  async function completeFromTmdb() {
    const id = parseInt(tmdbIdText, 10)
    setLoading(true)
    setError(null)
    try {
      const result = await lookupTmdbAction(id, film?.id)
      setLookup({ ...result, id })
      const d = result.details
      if (!d) {
        setError(`No se encontró la película ${id} en TMDB`)
        return
      }
      // Rewrites everything TMDB knows except the title (offered separately below, since
      // the DB keeps titles as cinemas list them) and the rating (TMDB has no ATP/+13).
      setField('director', d.director ?? '')
      setField('country', d.country ?? '')
      setField('duration', d.runtime != null ? String(d.runtime) : '')
      setField('voteAverage', d.voteAverage ?? '')
      setField('posterUrl', d.posterUrl ?? '')
      setField('synopsis', d.synopsis ?? '')
      setPoster(d.posterUrl ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error consultando TMDB')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form ref={formRef} action={action} className="space-y-6 max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="title">Title *</label>
          <input id="title" name="title" required defaultValue={v('title') as string}
            className="form-input" />
          {lookupIsCurrent && lookup.details?.title && (
            <p className="mt-1 text-xs text-neutral-500">
              Título en TMDB: <strong className="text-neutral-700">{lookup.details.title}</strong>{' '}
              <button type="button" onClick={() => setField('title', lookup.details!.title!)}
                className="underline hover:text-neutral-900">
                usar este
              </button>
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="tmdbId">TMDB ID</label>
          <div className="flex items-center gap-2">
            <div className="w-40 shrink-0">
              <input id="tmdbId" name="tmdbId" type="number" value={tmdbIdText}
                onChange={(e) => setTmdbIdText(e.target.value)}
                className="form-input" />
            </div>
            {validTmdbId && (
              <>
                <button type="button" disabled={loading} onClick={completeFromTmdb}
                  className="text-sm font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 px-3 py-2 rounded-md whitespace-nowrap disabled:opacity-50">
                  {loading ? 'Buscando…' : 'Completar desde TMDB'}
                </button>
                <a href={`https://www.themoviedb.org/movie/${tmdbIdText.trim()}`} target="_blank" rel="noopener noreferrer"
                  className="text-sm text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap">
                  Ver ↗
                </a>
              </>
            )}
          </div>
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
          {lookupIsCurrent && lookup.details && !error && (
            <p className="mt-1 text-xs text-green-700">Completado desde TMDB — revisá los campos y guardá.</p>
          )}
          {lookupIsCurrent && lookup.existing && (
            <p className="mt-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
              Otra película de la base ya tiene este TMDB ID: <strong>{lookup.existing.title}</strong>{' '}
              <a href={`/admin/films/${lookup.existing.id}`} target="_blank" rel="noopener noreferrer" className="underline">
                ver ↗
              </a>
              {' '}— puede ser un duplicado.
            </p>
          )}
        </div>

        <div>
          <label className="form-label" htmlFor="director">Director</label>
          <input id="director" name="director" defaultValue={v('director') as string}
            className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="country">Country</label>
          <input id="country" name="country" defaultValue={v('country') as string}
            className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="duration">Duration (min)</label>
          <input id="duration" name="duration" type="number" min="1" defaultValue={v('duration') as number}
            className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="rating">Rating</label>
          <input id="rating" name="rating" placeholder="ATP, +13…" defaultValue={v('rating') as string}
            className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="voteAverage">Vote average</label>
          <input id="voteAverage" name="voteAverage" type="number" step="0.1" min="0" max="10"
            defaultValue={v('vote_average') as string} className="form-input" />
        </div>

        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="posterUrl">Poster URL</label>
          <div className="flex items-start gap-3">
            {poster ? (
              // eslint-disable-next-line @next/next/no-img-element -- admin-only, arbitrary external poster URLs
              <img src={poster} alt="" className="w-12 h-16 rounded object-cover border border-neutral-200 shrink-0" />
            ) : (
              <div className="w-12 h-16 rounded bg-neutral-100 border border-neutral-200 shrink-0" />
            )}
            <div className="flex-1">
              <input id="posterUrl" name="posterUrl" type="url" defaultValue={v('poster') as string}
                onChange={(e) => setPoster(e.target.value)}
                className="form-input" />
            </div>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="synopsis">Synopsis</label>
          <textarea id="synopsis" name="synopsis" rows={4} defaultValue={v('overview') as string}
            className="form-input resize-none" />
        </div>

        <div className="sm:col-span-2 flex items-center gap-3">
          <input id="isFeatured" name="isFeatured" type="checkbox"
            defaultChecked={film?.isFeatured ?? false}
            className="h-4 w-4 rounded border-neutral-300 accent-neutral-900" />
          <label htmlFor="isFeatured" className="text-sm font-medium text-neutral-700">
            Show in hero section (featured)
          </label>
        </div>
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button type="submit"
          className="bg-neutral-900 text-white px-5 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors">
          {film ? 'Save changes' : 'Create film'}
        </button>
        <Link href="/admin/films" className="text-sm text-neutral-500 hover:text-neutral-900 transition-colors">
          Cancel
        </Link>
      </div>
    </form>
  )
}
