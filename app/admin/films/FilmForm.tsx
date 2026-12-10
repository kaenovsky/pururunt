'use client'
import type { AdminFilm } from '@/lib/admin-db'
import Link from 'next/link'
import { useRef, useState } from 'react'
import TmdbPanel from './TmdbPanel'
import PosterField from './PosterField'

interface FilmFormProps {
  film?: AdminFilm
  action: (formData: FormData) => Promise<void>
}

export default function FilmForm({ film, action }: FilmFormProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [poster, setPoster] = useState(film?.posterUrl ?? '')
  const [isSeries, setIsSeries] = useState(film?.isSeries ?? false)

  // Inputs stay uncontrolled (defaultValue + FormData on submit); the TMDB panel
  // reads and writes their DOM values directly. The poster is controlled because
  // it drives the preview.
  function getField(name: string) {
    if (name === 'posterUrl') return poster
    const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null
    return el?.value ?? ''
  }
  function setField(name: string, value: string) {
    if (name === 'posterUrl') return setPoster(value)
    const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null
    if (el) el.value = value
  }

  return (
    <form ref={formRef} action={action} className="space-y-6 max-w-3xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="title">Title *</label>
          <input id="title" name="title" required defaultValue={film?.title ?? ''} className="form-input" />
        </div>

        <div className="sm:col-span-2">
          <TmdbPanel
            filmId={film?.id}
            initialTmdbId={film?.tmdbId ?? null}
            title={film?.title ?? ''}
            series={isSeries}
            getField={getField}
            setField={setField}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="originalTitle">Original title</label>
          <input id="originalTitle" name="originalTitle" defaultValue={film?.originalTitle ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="director">Director</label>
          <input id="director" name="director" defaultValue={film?.director ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="country">Country</label>
          <input id="country" name="country" defaultValue={film?.country ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="duration">Duration (min)</label>
          <input id="duration" name="duration" type="number" min="1" defaultValue={film?.durationMinutes ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="rating">Rating</label>
          <input id="rating" name="rating" placeholder="ATP, +13…" defaultValue={film?.rating ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="voteAverage">Vote average</label>
          <input id="voteAverage" name="voteAverage" type="number" step="0.1" min="0" max="10"
            defaultValue={film?.voteAverage ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="originalLanguage">Original language</label>
          <input id="originalLanguage" name="originalLanguage" placeholder="fr, en, es…" maxLength={10}
            defaultValue={film?.originalLanguage ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="releaseDate">Release date</label>
          <input id="releaseDate" name="releaseDate" type="date" defaultValue={film?.releaseDate ?? ''} className="form-input" />
        </div>

        <div>
          <label className="form-label" htmlFor="genres">Genres</label>
          <input id="genres" name="genres" placeholder="Drama, Comedia" defaultValue={film?.genres?.join(', ') ?? ''} className="form-input" />
        </div>

        <div className="sm:col-span-2">
          <PosterField filmId={film?.id} value={poster} onChange={setPoster} />
        </div>

        <div className="sm:col-span-2">
          <label className="form-label" htmlFor="synopsis">Synopsis</label>
          <textarea id="synopsis" name="synopsis" rows={5} defaultValue={film?.synopsis ?? ''} className="form-input resize-y" />
        </div>

        <div className="sm:col-span-2 flex items-center gap-3">
          <input id="isFeatured" name="isFeatured" type="checkbox" defaultChecked={film?.isFeatured ?? false}
            className="h-4 w-4 rounded border-neutral-300 accent-neutral-900" />
          <label htmlFor="isFeatured" className="text-sm font-medium text-neutral-700">
            Show in hero section (featured)
          </label>
        </div>

        <div className="sm:col-span-2 flex items-start gap-3">
          <input id="isEvent" name="isEvent" type="checkbox" defaultChecked={film?.isEvent ?? false}
            className="h-4 w-4 mt-0.5 rounded border-neutral-300 accent-neutral-900" />
          <label htmlFor="isEvent" className="text-sm text-neutral-700">
            <span className="font-medium">Es un evento</span> (festival, ciclo, función especial)
            <span className="block text-xs text-neutral-500">Sin link a Letterboxd ni datos de película; las corridas TMDB y los filtros de salud lo saltean.</span>
          </label>
        </div>

        <div className="sm:col-span-2 flex items-start gap-3">
          <input id="isSeries" name="isSeries" type="checkbox" checked={isSeries} onChange={(e) => setIsSeries(e.target.checked)}
            className="h-4 w-4 mt-0.5 rounded border-neutral-300 accent-neutral-900" />
          <label htmlFor="isSeries" className="text-sm text-neutral-700">
            <span className="font-medium">Es una serie</span> (miniserie o episodios proyectados como película)
            <span className="block text-xs text-neutral-500">El TMDB ID es de TMDB TV (themoviedb.org/tv/…): la búsqueda y el comparar usan series. Sin link a Letterboxd; las corridas TMDB la saltean.</span>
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
