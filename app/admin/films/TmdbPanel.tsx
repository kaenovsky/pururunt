'use client'
import { useState } from 'react'
import { Search, ExternalLink, Check } from 'lucide-react'
import Poster from '@/app/components/Poster'
import { lookupTmdbAction, type TmdbLookup } from '../scrapers/actions'
import { searchTmdbAction } from './actions'
import type { TmdbSearchCandidate } from '@/lib/scraper/tmdb'
import { COMPARE_FIELDS, classify, cleanTitle, type RowStatus } from '@/lib/enrichment/compare'
import { tmdbUrl } from '@/lib/tmdb-url'

interface TmdbPanelProps {
  filmId?: number
  initialTmdbId: number | null
  /** Current film title, used to prefill the search box */
  title: string
  /** The film is a TV show: the id, search and link use TMDB TV */
  series: boolean
  getField: (name: string) => string
  setField: (name: string, value: string) => void
}

interface DiffRow {
  name: string
  label: string
  current: string
  proposed: string
  status: RowStatus
  note?: string
  image?: boolean
}

export default function TmdbPanel({ filmId, initialTmdbId, title, series, getField, setField }: TmdbPanelProps) {
  const [tmdbIdText, setTmdbIdText] = useState(initialTmdbId != null ? String(initialTmdbId) : '')
  const cleaned = cleanTitle(title)
  const [query, setQuery] = useState(cleaned.query)
  const [year, setYear] = useState(cleaned.year ?? '')
  const [candidates, setCandidates] = useState<TmdbSearchCandidate[] | null>(null)
  const [lookup, setLookup] = useState<(TmdbLookup & { id: number; series: boolean }) | null>(null)
  const [rows, setRows] = useState<DiffRow[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<'search' | 'compare' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applied, setApplied] = useState<number | null>(null)
  // Controlled on purpose: an uncontrolled hidden input written via the DOM gets
  // reset by React on the next render, so tmdb_synced_at was never saved.
  const [synced, setSynced] = useState(false)

  const validId = /^\d+$/.test(tmdbIdText.trim())

  async function search() {
    setBusy('search')
    setError(null)
    try {
      const res = await searchTmdbAction(query, year ? Number(year) : undefined, series)
      setCandidates(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error buscando en TMDB')
    } finally {
      setBusy(null)
    }
  }

  async function compare(id: number) {
    setBusy('compare')
    setError(null)
    setApplied(null)
    setSynced(false)
    try {
      const result = await lookupTmdbAction(id, filmId, series)
      setLookup({ ...result, id, series })
      const d = result.details
      if (!d) {
        setRows([])
        setError(series ? `No se encontró la serie ${id} en TMDB (TV)` : `No se encontró la película ${id} en TMDB`)
        return
      }
      const next: DiffRow[] = COMPARE_FIELDS.map((f) => {
        const current = getField(f.name)
        const proposed = f.fromTmdb(d) ?? ''
        const status = classify(f.column, current, proposed)
        return { name: f.name, label: f.label, current, proposed, status, image: f.image, note: f.note?.(d, status) }
      })
      setRows(next)
      setSelected(new Set(
        next.filter((r) => r.status === 'fill' && !COMPARE_FIELDS.find((f) => f.name === r.name)?.defaultOff).map((r) => r.name),
      ))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error consultando TMDB')
    } finally {
      setBusy(null)
    }
  }

  function pick(c: TmdbSearchCandidate) {
    setTmdbIdText(String(c.id))
    setCandidates(null)
    compare(c.id)
  }

  function toggle(name: string) {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(name)) n.delete(name)
      else n.add(name)
      return n
    })
  }

  function apply() {
    for (const r of rows) if (selected.has(r.name)) setField(r.name, r.proposed)
    setSynced(true)
    setApplied(selected.size)
    setRows([])
  }

  const actionable = rows.filter((r) => r.status === 'fill' || r.status === 'conflict')
  const lookupIsCurrent = lookup != null && String(lookup.id) === tmdbIdText.trim() && lookup.series === series

  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 space-y-4">
      <input type="hidden" name="tmdbSynced" value={synced ? '1' : ''} />

      {/* ID + compare */}
      <div>
        <label className="form-label" htmlFor="tmdbId">TMDB ID{series && <span className="font-normal text-neutral-500"> (serie: id de TMDB TV)</span>}</label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <input id="tmdbId" name="tmdbId" type="number" value={tmdbIdText}
              onChange={(e) => setTmdbIdText(e.target.value)} className="form-input" />
          </div>
          <button type="button" disabled={!validId || busy !== null} onClick={() => compare(parseInt(tmdbIdText, 10))}
            className="text-sm font-medium text-white bg-neutral-900 hover:bg-neutral-700 px-3 py-2 rounded-md disabled:opacity-40">
            {busy === 'compare' ? 'Comparando…' : 'Comparar con TMDB'}
          </button>
          {validId && (
            <a href={tmdbUrl(tmdbIdText.trim(), series)} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
              Ver en TMDB <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>

      {/* Title search */}
      <div>
        <label className="form-label" htmlFor="tmdbQuery">Buscar en TMDB por título{series ? ' (series)' : ''}</label>
        <div className="flex gap-2">
          <input id="tmdbQuery" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
            className="form-input flex-1" placeholder="Título" />
          <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
            className="form-input w-20!" placeholder="Año" inputMode="numeric" />
          <button type="button" onClick={search} disabled={!query.trim() || busy !== null}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 px-3 py-2 rounded-md disabled:opacity-40">
            <Search size={14} /> {busy === 'search' ? 'Buscando…' : 'Buscar'}
          </button>
        </div>
        {candidates && (
          candidates.length === 0 ? (
            <p className="mt-2 text-xs text-neutral-500">Sin resultados. Probá con el título original o sin el año.</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {candidates.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => pick(c)}
                    className="w-full text-left group rounded-md bg-white border border-neutral-200 hover:border-neutral-900 p-2 transition-colors">
                    <Poster src={c.posterUrl} alt={c.title} className="w-full aspect-2/3 object-cover rounded" />
                    <p className="mt-1.5 text-xs font-semibold leading-tight line-clamp-2">{c.title}</p>
                    <p className="text-[11px] text-neutral-500 truncate">
                      {c.year ?? 's/f'}{c.originalTitle && c.originalTitle !== c.title ? ` · ${c.originalTitle}` : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {lookupIsCurrent && lookup.existing && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
          Otra película de la base ya tiene este TMDB ID: <strong>{lookup.existing.title}</strong>{' '}
          <a href={`/admin/films/${lookup.existing.id}`} target="_blank" rel="noopener noreferrer" className="underline">ver ↗</a>
          {' '}— puede ser un duplicado.
        </p>
      )}

      {applied !== null && (
        <p className="inline-flex items-center gap-1.5 text-xs text-green-700">
          <Check size={14} />
          {applied > 0 ? `${applied} campo${applied > 1 ? 's' : ''} completado${applied > 1 ? 's' : ''} desde TMDB.` : 'Marcada como revisada.'}{' '}
          Revisá y guardá.
        </p>
      )}

      {/* Diff */}
      {rows.length > 0 && (
        <div className="bg-white rounded-md border border-neutral-200 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-neutral-50 text-neutral-500">
              <tr>
                <th className="w-8 px-2 py-2" />
                <th className="text-left px-2 py-2 font-semibold">Campo</th>
                <th className="text-left px-2 py-2 font-semibold">Actual</th>
                <th className="text-left px-2 py-2 font-semibold">TMDB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <tr key={r.name} className={r.status === 'same' || r.status === 'missing' ? 'text-neutral-400' : ''}>
                  <td className="px-2 py-2 align-top">
                    {(r.status === 'fill' || r.status === 'conflict') && (
                      <input type="checkbox" checked={selected.has(r.name)} onChange={() => toggle(r.name)}
                        className="h-4 w-4 accent-neutral-900" aria-label={`Usar ${r.label} de TMDB`} />
                    )}
                  </td>
                  <td className="px-2 py-2 align-top font-medium whitespace-nowrap">
                    {r.label}
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-2 py-2 align-top max-w-56"><Value row={r} which="current" /></td>
                  <td className="px-2 py-2 align-top max-w-56">
                    <Value row={r} which="proposed" />
                    {r.note && <p className="mt-1 text-[11px] text-amber-700">{r.note}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between gap-3 px-3 py-2 bg-neutral-50 border-t border-neutral-200">
            <p className="text-[11px] text-neutral-500">
              {actionable.length === 0 ? 'Nada para cambiar: los datos coinciden con TMDB.' : 'Los campos vacíos vienen marcados. Los conflictos, no.'}
            </p>
            <button type="button" onClick={apply}
              className="text-xs font-semibold text-white bg-neutral-900 hover:bg-neutral-700 px-3 py-1.5 rounded-md whitespace-nowrap">
              {selected.size > 0 ? `Aplicar ${selected.size} cambio${selected.size > 1 ? 's' : ''}` : 'Marcar como revisada'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: RowStatus }) {
  const map: Record<RowStatus, [string, string]> = {
    fill: ['vacío', 'bg-green-100 text-green-800'],
    conflict: ['distinto', 'bg-amber-100 text-amber-800'],
    same: ['igual', 'bg-neutral-100 text-neutral-500'],
    missing: ['sin dato', 'bg-neutral-100 text-neutral-500'],
  }
  const [label, cls] = map[status]
  return <span className={`ml-1.5 inline-block px-1.5 py-px rounded text-[10px] font-semibold ${cls}`}>{label}</span>
}

function Value({ row, which }: { row: DiffRow; which: 'current' | 'proposed' }) {
  const v = row[which]
  if (!v.trim()) return <span className="text-neutral-300">—</span>
  if (row.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={v} alt="" className="w-10 h-14 object-cover rounded border border-neutral-200" />
  }
  return <span className="line-clamp-3 break-words">{v}</span>
}
