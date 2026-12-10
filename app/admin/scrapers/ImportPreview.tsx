'use client'
import { useState, useTransition } from 'react'
import type { ImportPlan, ImportPlanMovie, ImportDecisions, ImportResult, MovieOverride } from '@/lib/scraper/import'
import { confirmImportAction, lookupTmdbAction, type TmdbLookup } from './actions'
import { tmdbUrl } from '@/lib/tmdb-url'

function Poster({ src, alt }: { src: string | null; alt: string }) {
  if (!src) return <div className="w-12 h-16 rounded bg-neutral-100 border border-neutral-200 shrink-0" />
  // eslint-disable-next-line @next/next/no-img-element -- admin-only tool, arbitrary external poster URLs
  return <img src={src} alt={alt} className="w-12 h-16 rounded object-cover border border-neutral-200 shrink-0" />
}

export default function ImportPreview({
  plan,
  onDone,
  llmNotes,
}: {
  plan: ImportPlan
  onDone: () => void
  llmNotes?: Record<string, string>
}) {
  const [pending, startTransition] = useTransition()
  const [merge, setMerge] = useState<Record<string, boolean>>({})
  const [deleteIds, setDeleteIds] = useState<Set<number>>(
    new Set(plan.orphanScreenings.map((o) => o.screeningId))
  )
  const [overrides, setOverrides] = useState<Record<string, MovieOverride>>({})
  const [result, setResult] = useState<ImportResult | null>(null)
  // Per new movie: result of "Completar desde TMDB" for a hand-entered ID.
  const [tmdbLookups, setTmdbLookups] = useState<Record<string, TmdbLookup & { id: number; series: boolean }>>({})
  const [tmdbLoading, setTmdbLoading] = useState<Record<string, boolean>>({})
  const [tmdbErrors, setTmdbErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const newMovies = plan.movies.filter((m) => m.status === 'new')
  const existingMovies = plan.movies.filter((m) => m.status === 'existing')
  const duplicateMovies = plan.movies.filter((m) => m.status === 'possible_duplicate')

  function setOverride<F extends keyof MovieOverride>(key: string, field: F, value: MovieOverride[F]) {
    setOverrides((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }))
  }

  const newScreenings = plan.screenings.filter((s) => s.status === 'new')
  const unchangedScreenings = plan.screenings.filter((s) => s.status === 'unchanged')

  function toggleDelete(id: number) {
    setDeleteIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function confirm() {
    setError(null)
    const decisions: ImportDecisions = {
      mergeDuplicates: Object.fromEntries([
        ...duplicateMovies
          .filter((m) => merge[m.key] && m.duplicateSuggestionId)
          .map((m) => [m.key, m.duplicateSuggestionId as number]),
        ...newMovies
          .filter((m) => merge[m.key] && tmdbLookups[m.key]?.existing &&
            (overrides[m.key]?.tmdbId ?? String(m.tmdbId ?? '')) === String(tmdbLookups[m.key].id) &&
            !!overrides[m.key]?.isSeries === tmdbLookups[m.key].series)
          .map((m) => [m.key, tmdbLookups[m.key].existing!.id]),
      ]),
      deleteOrphanIds: Array.from(deleteIds),
      movieOverrides: overrides,
    }
    startTransition(async () => {
      try {
        setResult(await confirmImportAction(plan, decisions))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error desconocido')
      }
    })
  }

  if (result) {
    return (
      <div className="text-sm space-y-3">
        <p className="font-medium text-neutral-900">Import completado.</p>
        <ul className="text-neutral-600 list-disc list-inside space-y-0.5">
          <li>{result.moviesCreated} películas creadas, {result.moviesUpdated} actualizadas</li>
          <li>{result.screeningsCreated} funciones nuevas</li>
          <li>{result.screeningsDeleted} funciones eliminadas</li>
        </ul>
        <button type="button" onClick={onDone} className="text-sm text-neutral-500 hover:text-neutral-900 underline">
          Cerrar
        </button>
      </div>
    )
  }

  async function completeFromTmdb(m: ImportPlanMovie, idText: string) {
    const id = parseInt(idText, 10)
    const series = !!overrides[m.key]?.isSeries
    setTmdbLoading((p) => ({ ...p, [m.key]: true }))
    setTmdbErrors((p) => ({ ...p, [m.key]: '' }))
    try {
      const lookup = await lookupTmdbAction(id, undefined, series)
      setTmdbLookups((p) => ({ ...p, [m.key]: { ...lookup, id, series } }))
      // Default to linking when the movie is already in the DB — that's almost always right.
      setMerge((p) => ({ ...p, [m.key]: !!lookup.existing }))
      const d = lookup.details
      if (!d) {
        setTmdbErrors((p) => ({ ...p, [m.key]: series ? `No se encontró la serie ${id} en TMDB (TV)` : `No se encontró la película ${id} en TMDB` }))
        return
      }
      // Title and rating stay as the cinema lists them. Duration only fills a gap, since
      // the cinema's runtime reflects the cut actually shown (same rule as the auto-match).
      setOverrides((prev) => {
        const cur = prev[m.key] ?? {}
        const currentDuration = cur.duration ?? (m.duration != null ? String(m.duration) : '')
        return {
          ...prev,
          [m.key]: {
            ...cur,
            director: d.director ?? cur.director ?? m.director ?? '',
            originalTitle: d.originalTitle ?? cur.originalTitle ?? m.originalTitle ?? '',
            country: d.country ?? cur.country ?? m.country ?? '',
            synopsis: d.synopsis ?? cur.synopsis ?? m.synopsis ?? '',
            posterUrl: d.posterUrl ?? cur.posterUrl ?? m.posterUrl ?? '',
            voteAverage: d.voteAverage ?? '',
            duration: currentDuration || (d.runtime != null ? String(d.runtime) : ''),
          },
        }
      })
    } catch (e) {
      setTmdbErrors((p) => ({ ...p, [m.key]: e instanceof Error ? e.message : 'Error consultando TMDB' }))
    } finally {
      setTmdbLoading((p) => ({ ...p, [m.key]: false }))
    }
  }

  type TextField = Exclude<keyof MovieOverride, 'isFeatured' | 'isSeries'>
  function editableField(m: ImportPlanMovie, field: TextField, current: string | null) {
    return overrides[m.key]?.[field] ?? current ?? ''
  }

  return (
    <div className="space-y-5 text-sm">
      {plan.unresolvedRooms.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
          No se encontraron las salas: {plan.unresolvedRooms.join(', ')}. Esas funciones no se van a importar — creá la sala en Cinemas primero (&quot;General&quot; para los cines que no informan sala).
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-neutral-600">
        <span>{newMovies.length} películas nuevas</span>
        <span>{existingMovies.length} existentes</span>
        <span>{duplicateMovies.length} posibles duplicados</span>
        <span>{newScreenings.length} funciones nuevas</span>
        <span>{unchangedScreenings.length} sin cambios</span>
      </div>

      {newMovies.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900 mb-2">Películas nuevas — revisá y editá antes de cargar</h3>
          <ul className="space-y-3">
            {newMovies.map((m) => (
              <li key={m.key} className="border border-neutral-200 rounded-md p-3 space-y-2">
                {llmNotes?.[m.title] && (
                  <p className="text-xs text-neutral-500 italic">🤖 {llmNotes[m.title]}</p>
                )}
                {!editableField(m, 'tmdbId', m.tmdbId != null ? String(m.tmdbId) : null) && (
                  <p className="text-xs text-amber-600">
                    ⚠️ No encontrada en TMDB — no pudimos verificar automáticamente si ya existe en la base. Revisá a mano si es una película under/argentina que ya cargaste antes.
                  </p>
                )}
                <div className="flex gap-3">
                  <Poster src={editableField(m, 'posterUrl', m.posterUrl) || null} alt={m.title} />
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <input
                          value={editableField(m, 'title', m.title)}
                          onChange={(e) => setOverride(m.key, 'title', e.target.value)}
                          className="form-input font-medium"
                          placeholder="Título"
                        />
                      </div>
                      <div className="w-20 shrink-0">
                        <input
                          value={editableField(m, 'rating', m.rating)}
                          onChange={(e) => setOverride(m.key, 'rating', e.target.value)}
                          placeholder="Rating"
                          className="form-input"
                        />
                      </div>
                      <div className="w-20 shrink-0">
                        <input
                          value={editableField(m, 'duration', m.duration != null ? String(m.duration) : null)}
                          onChange={(e) => setOverride(m.key, 'duration', e.target.value)}
                          placeholder="Min."
                          className="form-input"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <input
                          value={editableField(m, 'director', m.director)}
                          onChange={(e) => setOverride(m.key, 'director', e.target.value)}
                          placeholder="Director"
                          className="form-input"
                        />
                      </div>
                      <div className="flex-1">
                        <input
                          value={editableField(m, 'originalTitle', m.originalTitle)}
                          onChange={(e) => setOverride(m.key, 'originalTitle', e.target.value)}
                          placeholder="Título original"
                          className="form-input"
                        />
                      </div>
                      <div className="w-28 shrink-0">
                        <input
                          value={editableField(m, 'country', m.country)}
                          onChange={(e) => setOverride(m.key, 'country', e.target.value)}
                          placeholder="País"
                          className="form-input"
                        />
                      </div>
                    </div>
                    <textarea
                      value={editableField(m, 'synopsis', m.synopsis)}
                      onChange={(e) => setOverride(m.key, 'synopsis', e.target.value)}
                      rows={2}
                      placeholder="Sinopsis"
                      className="form-input resize-none w-full text-xs"
                    />
                    <input
                      value={editableField(m, 'posterUrl', m.posterUrl)}
                      onChange={(e) => setOverride(m.key, 'posterUrl', e.target.value)}
                      placeholder="URL del poster"
                      className="form-input w-full text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <div className="w-28 shrink-0">
                        <input
                          value={editableField(m, 'tmdbId', m.tmdbId != null ? String(m.tmdbId) : null)}
                          onChange={(e) => setOverride(m.key, 'tmdbId', e.target.value)}
                          inputMode="numeric"
                          placeholder={overrides[m.key]?.isSeries ? 'TMDB TV ID' : 'TMDB ID'}
                          className="form-input text-xs"
                        />
                      </div>
                      <label className="flex items-center gap-1 text-xs text-neutral-600 whitespace-nowrap" title="El ID es de TMDB TV (themoviedb.org/tv/…)">
                        <input
                          type="checkbox"
                          checked={!!overrides[m.key]?.isSeries}
                          onChange={(e) => setOverride(m.key, 'isSeries', e.target.checked)}
                          className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                        />
                        Serie
                      </label>
                      {(() => {
                        const id = editableField(m, 'tmdbId', m.tmdbId != null ? String(m.tmdbId) : null)
                        if (!/^\d+$/.test(id)) return null
                        return (
                          <>
                            <button
                              type="button"
                              disabled={tmdbLoading[m.key]}
                              onClick={() => completeFromTmdb(m, id)}
                              className="text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 px-2 py-1 rounded whitespace-nowrap disabled:opacity-50"
                            >
                              {tmdbLoading[m.key] ? 'Buscando…' : 'Completar desde TMDB'}
                            </button>
                            <a
                              href={tmdbUrl(id, overrides[m.key]?.isSeries)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap"
                            >
                              Ver ↗
                            </a>
                          </>
                        )
                      })()}
                      <div className="w-20 shrink-0">
                        <input
                          value={editableField(m, 'voteAverage', m.voteAverage)}
                          onChange={(e) => setOverride(m.key, 'voteAverage', e.target.value)}
                          inputMode="decimal"
                          placeholder="Vote avg"
                          className="form-input text-xs"
                        />
                      </div>
                      <label className="ml-auto flex items-center gap-1.5 text-xs text-neutral-600 whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={!!overrides[m.key]?.isFeatured}
                          onChange={(e) => setOverride(m.key, 'isFeatured', e.target.checked)}
                          className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                        />
                        Destacada (hero)
                      </label>
                    </div>
                    {tmdbErrors[m.key] && <p className="text-xs text-red-600">{tmdbErrors[m.key]}</p>}
                    {(() => {
                      const lookup = tmdbLookups[m.key]
                      const existing = lookup?.existing
                      // Stale once the ID was edited after the lookup.
                      if (!existing || editableField(m, 'tmdbId', m.tmdbId != null ? String(m.tmdbId) : null) !== String(lookup.id) ||
                        !!overrides[m.key]?.isSeries !== lookup.series) return null
                      return (
                        <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                          <Poster src={existing.posterUrl} alt={existing.title} />
                          <div className="flex-1 text-xs text-amber-800 space-y-1">
                            <p>
                              Ya existe en la base con este TMDB ID: <strong>{existing.title}</strong>{' '}
                              <a href={`/admin/films/${existing.id}`} target="_blank" rel="noopener noreferrer" className="underline">ver ↗</a>
                            </p>
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={!!merge[m.key]}
                                onChange={(e) => setMerge((p) => ({ ...p, [m.key]: e.target.checked }))}
                                className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                              />
                              Usar la existente en vez de crear una nueva
                            </label>
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {existingMovies.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900 mb-2">Películas existentes (match exacto de título)</h3>
          <ul className="space-y-1.5">
            {existingMovies.map((m) => (
              <li key={m.key} className="flex items-center gap-2 text-neutral-600">
                <Poster src={m.matchedMoviePoster} alt={m.title} />
                <span className="flex-1">
                  <strong className="text-neutral-900">{m.title}</strong>
                  {m.matchedMovieManualEdit && (
                    <span className="text-xs text-amber-600 ml-2">tiene edición manual — no se pisa</span>
                  )}
                </span>
                <a
                  href={`/admin/films/${m.matchedMovieId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap"
                >
                  Ver en admin ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {duplicateMovies.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900 mb-2">Posibles duplicados — confirmá si son la misma película</h3>
          <ul className="space-y-3">
            {duplicateMovies.map((m) => (
              <li key={m.key} className="border border-neutral-200 rounded-md p-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex gap-2">
                    <Poster src={m.posterUrl} alt={m.title} />
                    <div>
                      <p className="text-xs text-neutral-400 mb-0.5">Recién scrapeada</p>
                      <p className="font-medium text-neutral-900">{m.title}</p>
                      {m.rating && <p className="text-xs text-neutral-500">{m.rating}</p>}
                      {m.synopsis && <p className="text-xs text-neutral-600 line-clamp-3">{m.synopsis}</p>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Poster src={m.duplicateSuggestionPoster} alt={m.duplicateSuggestionTitle ?? ''} />
                    <div>
                      <p className="text-xs text-neutral-400 mb-0.5">
                        Ya en la base —{' '}
                        <a
                          href={`/admin/films/${m.duplicateSuggestionId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-neutral-900"
                        >
                          ver ↗
                        </a>
                        {m.duplicateSuggestionSource === 'llm' && (
                          <span className="ml-2 text-neutral-400">🤖 sugerido por IA</span>
                        )}
                      </p>
                      <p className="font-medium text-neutral-900">{m.duplicateSuggestionTitle}</p>
                      {m.duplicateSuggestionRating && <p className="text-xs text-neutral-500">{m.duplicateSuggestionRating}</p>}
                      {m.duplicateSuggestionSynopsis && (
                        <p className="text-xs text-neutral-600 line-clamp-3">{m.duplicateSuggestionSynopsis}</p>
                      )}
                    </div>
                  </div>
                </div>
                <label className="flex items-center gap-2 mt-2 pt-2 border-t border-neutral-100">
                  <input
                    type="checkbox"
                    checked={!!merge[m.key]}
                    onChange={(e) => setMerge((prev) => ({ ...prev, [m.key]: e.target.checked }))}
                    className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                  />
                  <span className="text-neutral-700">Son la misma película — fusionar en vez de crear una nueva</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.orphanScreenings.length > 0 && (
        <div>
          <h3 className="font-medium text-neutral-900 mb-2">Funciones que ya no aparecen (¿eliminar?)</h3>
          <ul className="space-y-1">
            {plan.orphanScreenings.map((o) => (
              <li key={o.screeningId} className="flex items-center gap-2 text-neutral-600">
                <input
                  type="checkbox"
                  checked={deleteIds.has(o.screeningId)}
                  onChange={() => toggleDelete(o.screeningId)}
                  className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                />
                Sala {o.roomNumber} · {o.date} {o.time} — {o.movieTitle}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-red-600">{error}</p>}

      <div className="flex items-center gap-3 pt-2">
        <button
          type="button"
          disabled={pending}
          onClick={confirm}
          className="bg-neutral-900 text-white px-5 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-50"
        >
          {pending ? 'Importando…' : 'Confirmar import'}
        </button>
        <button type="button" onClick={onDone} className="text-sm text-neutral-500 hover:text-neutral-900 transition-colors">
          Cancelar
        </button>
      </div>
    </div>
  )
}
