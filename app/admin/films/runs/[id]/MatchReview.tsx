'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { ExternalLink, Search, Check, AlertTriangle, CalendarX, Calendar } from 'lucide-react'
import Poster from '@/app/components/Poster'
import ConfirmButton from '@/app/admin/components/ConfirmButton'
import { searchTmdbAction } from '../../actions'
import { resolveMatchAction, deleteFilmFromRunAction, mergeFilmAction } from '../actions'
import type { MatchDecision } from '@/lib/enrichment/run'

export interface TmdbCard {
  id: number
  title: string | null
  originalTitle: string | null
  year: string | null
  director?: string | null
  runtime?: number | null
  posterUrl: string | null
  synopsis?: string | null
}

export interface MatchItem {
  proposalId: number
  movieId: number
  title: string
  posterUrl: string | null
  status: string
  decidedBy: string | null
  message: string | null
  currentTmdbId: number | null
  proposed: TmdbCard | null
  /** proposedValue was an id but TMDB didn't return it */
  proposedId: number | null
  film: {
    director: string | null
    durationMinutes: number | null
    synopsis: string | null
    originalTitle: string | null
    manualEdit: boolean | null
    screenings: { total: number; upcoming: number; first: string; last: string; cinemas: string | null } | null
  } | null
  /** Other films that have (or get in this run) the suggested TMDB id */
  sameTmdb: { id: number; title: string; screenings: number }[]
}

const fmtDate = (d: string) => d.split('-').reverse().slice(0, 2).join('/') + '/' + d.slice(2, 4)

export default function MatchReview({ runId, runStatus, items }: { runId: number; runStatus: string; items: MatchItem[] }) {
  // Items stay on screen after deciding (even with "solo pendientes"), until the page changes.
  const [shown] = useState(items)
  if (shown.length === 0) {
    return <p className="bg-white rounded-xl border border-neutral-200 px-4 py-10 text-center text-sm text-neutral-400">Nada por acá. 🎉</p>
  }
  return (
    <ul className="space-y-3">
      {shown.map((it) => <MatchCard key={it.proposalId} runId={runId} runStatus={runStatus} item={it} />)}
    </ul>
  )
}

function MatchCard({ runId, runStatus, item }: { runId: number; runStatus: string; item: MatchItem }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ text: string; undoable: boolean } | null>(null)
  const [searching, setSearching] = useState(false)
  const [changing, setChanging] = useState(false)
  const editable = runStatus === 'reviewing' || runStatus === 'applied'
  // Already decided (by a rule, the AI or you) but not applied yet → can be changed.
  const changeable = runStatus === 'reviewing' && item.status !== 'applied' && done?.text !== 'Película borrada'
  const open = (item.status === 'pending' && !done) || changing
  const sc = item.film?.screenings
  const suggestsId = item.proposedId != null

  function decide(decision: MatchDecision, undoable = runStatus === 'reviewing') {
    setError(null)
    startTransition(async () => {
      const res = await resolveMatchAction(runId, item.proposalId, decision)
      if ('error' in res) setError(res.error)
      else {
        setDone(decision.type === 'pending' ? null : { text: res.ok, undoable })
        setSearching(false)
        setChanging(false)
      }
    })
  }

  const by = item.decidedBy === 'ai' ? ' por la IA' : item.decidedBy === 'rule' ? ' por regla' : item.decidedBy === 'user' ? ' por vos' : ''
  function merge(targetId: number) {
    setError(null)
    startTransition(async () => {
      const res = await mergeFilmAction(runId, item.proposalId, targetId)
      if ('error' in res) setError(res.error)
      else { setDone({ text: res.ok, undoable: false }); setChanging(false) }
    })
  }

  const decidedLabel = !open && !done
    ? (item.status === 'rejected' ? 'Salteada' : item.status === 'applied' ? 'Aplicada' : 'Aceptada') + by
    : null

  return (
    <li className={`bg-white rounded-xl border p-4 ${done?.text === 'Película borrada' ? 'opacity-40' : ''} ${!sc ? 'border-red-200' : 'border-neutral-200'}`}>
      {/* Our film */}
      <div className="flex items-start gap-3">
        <Poster src={item.posterUrl} alt="" loading="lazy" className="w-14 aspect-2/3 rounded object-cover border border-neutral-200 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/films/${item.movieId}`} target="_blank" className="text-sm font-semibold text-neutral-900 hover:underline">
              {item.title}
            </Link>
            {item.film?.manualEdit && <span className="px-1.5 py-px rounded text-[10px] font-semibold bg-sky-50 text-sky-800">editada a mano</span>}
          </div>
          <p className="text-xs text-neutral-600 mt-0.5">
            {[item.film?.director, item.film?.durationMinutes && `${item.film.durationMinutes} min`, item.film?.originalTitle].filter(Boolean).join(' · ') || <span className="text-neutral-400">Sin director ni duración</span>}
          </p>
          {item.film?.synopsis && <p className="text-xs text-neutral-500 mt-1 line-clamp-2">{item.film.synopsis}</p>}
          <div className="mt-1.5">
            {sc ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-neutral-600">
                <Calendar size={12} />
                {sc.total} {sc.total === 1 ? 'función' : 'funciones'}
                {sc.upcoming > 0 && <strong className="text-green-700"> · {sc.upcoming} próximas</strong>}
                {' · '}{sc.first === sc.last ? fmtDate(sc.first) : `${fmtDate(sc.first)} → ${fmtDate(sc.last)}`}
                {sc.cinemas && ` · ${sc.cinemas}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                <CalendarX size={12} /> Sin funciones: probablemente basura (ciclo, evento o carga duplicada)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* The question */}
      <div className="mt-3 rounded-lg bg-neutral-50 border border-neutral-200 p-3">
        <p className="text-xs font-semibold text-neutral-800 mb-2">
          {suggestsId
            ? item.currentTmdbId ? '¿Es esta la película correcta? (el TMDB que tenía parecía otra)' : '¿Es esta la película?'
            : item.currentTmdbId
              ? `El TMDB que tenía (${item.currentTmdbId}) parece otra película y no encontramos la correcta. ¿Está en TMDB?`
              : 'No la encontramos en TMDB. ¿Confirmás que no está?'}
        </p>

        {suggestsId && (
          item.proposed ? <Candidate c={item.proposed} /> : <p className="text-xs text-neutral-500">TMDB {item.proposedId} (no se pudo cargar)</p>
        )}
        {item.message && <Reason message={item.message} />}

        {item.sameTmdb.length > 0 && (
          <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs">
            <p className="font-semibold text-amber-900 mb-1">Esta peli ya está cargada con otro nombre:</p>
            <ul className="space-y-1">
              {item.sameTmdb.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/films/${o.id}`} target="_blank" className="underline">{o.title}</Link>
                  <span className="text-amber-800">#{o.id} · {o.screenings} funciones</span>
                  {editable && done?.text !== 'Película borrada' && !done?.text.startsWith('Fusionada') && (
                    <Btn primary disabled={pending} onClick={() => merge(o.id)}>
                      Fusionar esta en esa{sc ? ` (pasa ${sc.total} funciones)` : ''}
                    </Btn>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {open && editable && (
          <div className="flex flex-wrap gap-2 mt-3">
            {suggestsId ? (
              <>
                <Btn primary disabled={pending} onClick={() => decide({ type: 'accept' })}>Sí, es esta</Btn>
                <Btn disabled={pending} onClick={() => setSearching((v) => !v)}><Search size={12} /> No, buscar otra</Btn>
                <Btn disabled={pending} onClick={() => decide({ type: 'not_on_tmdb' })}
                  title="Queda marcada como 'no está en TMDB' y las próximas corridas no la vuelven a buscar">
                  No está en TMDB
                </Btn>
              </>
            ) : (
              <>
                <Btn primary disabled={pending} onClick={() => decide({ type: 'accept' })}
                  title="Queda marcada como 'no está en TMDB' y las próximas corridas no la vuelven a buscar">
                  Confirmar: no está en TMDB
                </Btn>
                <Btn disabled={pending} onClick={() => setSearching((v) => !v)}><Search size={12} /> Sí está: buscarla</Btn>
              </>
            )}
            <Btn disabled={pending} onClick={() => decide({ type: 'reject' }, runStatus === 'reviewing')}
              title="No cambia nada: la peli queda como está y vuelve a aparecer en la próxima corrida">
              Saltear por ahora
            </Btn>
            <ConfirmButton
              tone="danger"
              title={`¿Borrar "${item.title}"?`}
              confirmLabel="Borrar"
              disabled={pending}
              className={`text-xs font-medium px-2.5 py-1 rounded-md border bg-white disabled:opacity-40 ${!sc ? 'border-red-300 text-red-700 hover:bg-red-50' : 'border-neutral-300 text-neutral-500 hover:bg-neutral-100'}`}
              body={sc
                ? <>Tiene <strong>{sc.total} funciones</strong>{sc.upcoming > 0 && <> ({sc.upcoming} próximas)</>} que se borran con ella. No se puede deshacer.</>
                : 'No tiene funciones. Se borra la ficha y no se puede deshacer.'}
              action={async () => {
                const res = await deleteFilmFromRunAction(runId, item.proposalId)
                if ('error' in res) throw new Error(res.error)
                setDone({ text: res.ok, undoable: false })
              }}
            >
              Borrar peli
            </ConfirmButton>
          </div>
        )}

        {searching && open && <TmdbSearch defaultQuery={item.title} disabled={pending} onPick={(id) => decide({ type: 'assign', tmdbId: id })} />}

        {(done || decidedLabel) && (
          <div className="flex items-center gap-2 mt-3 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-green-700"><Check size={13} /> {done?.text ?? decidedLabel}</span>
            {changeable && !changing && !done?.text.startsWith('Fusionada') && (
              <button type="button" disabled={pending} onClick={() => setChanging(true)} className="text-neutral-500 underline hover:text-neutral-900 disabled:opacity-40">
                Cambiar
              </button>
            )}
            {done?.undoable && (
              <button type="button" disabled={pending} onClick={() => decide({ type: 'pending' })} className="text-neutral-500 underline hover:text-neutral-900 disabled:opacity-40">
                Deshacer
              </button>
            )}
          </div>
        )}
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      </div>
    </li>
  )
}

function Reason({ message }: { message: string }) {
  const [reason, doubt] = message.split(' — Revisar: ')
  return (
    <div className="mt-2 space-y-1">
      <p className="text-[11px] text-neutral-500">{reason}</p>
      {doubt && (
        <p className="inline-flex items-start gap-1 text-[11px] font-medium text-amber-800">
          <AlertTriangle size={12} className="mt-px shrink-0" /> Duda: {doubt}
        </p>
      )}
    </div>
  )
}

function Candidate({ c, action }: { c: TmdbCard; action?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 bg-white border border-neutral-200 rounded-md p-2">
      <Poster src={c.posterUrl} alt="" loading="lazy" className="w-12 aspect-2/3 rounded object-cover shrink-0" />
      <div className="flex-1 min-w-0 text-xs">
        <p className="font-semibold text-neutral-900">
          {c.title} <span className="font-normal text-neutral-500">({c.year ?? 's/f'})</span>
        </p>
        <p className="text-neutral-600">
          {[c.originalTitle !== c.title && c.originalTitle, c.director, c.runtime && `${c.runtime} min`].filter(Boolean).join(' · ')}
        </p>
        {c.synopsis && <p className="text-neutral-500 line-clamp-2 mt-0.5">{c.synopsis}</p>}
        <a href={`https://www.themoviedb.org/movie/${c.id}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-neutral-400 hover:text-neutral-700 mt-0.5">
          Ver en TMDB <ExternalLink size={10} />
        </a>
      </div>
      {action}
    </div>
  )
}

function TmdbSearch({ defaultQuery, disabled, onPick }: { defaultQuery: string; disabled: boolean; onPick: (id: number) => void }) {
  const [query, setQuery] = useState(defaultQuery)
  const [results, setResults] = useState<TmdbCard[] | null>(null)
  const [loading, startLoading] = useTransition()
  // Pasting an id or a themoviedb.org URL assigns it directly.
  const directId = query.trim().match(/^(\d+)$|themoviedb\.org\/movie\/(\d+)/)
  const id = directId ? Number(directId[1] ?? directId[2]) : null

  function search() {
    startLoading(async () => {
      const res = await searchTmdbAction(query)
      setResults(res.map((r) => ({ id: r.id, title: r.title, originalTitle: r.originalTitle, year: r.year, posterUrl: r.posterUrl, synopsis: r.overview })))
    })
  }

  return (
    <div className="mt-3 border-t border-neutral-200 pt-3">
      <form onSubmit={(e) => { e.preventDefault(); if (!id) search() }} className="flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Título, ID o URL de TMDB"
          className="flex-1 text-xs border border-neutral-300 rounded-md px-2 py-1.5" />
        {id ? (
          <Btn primary disabled={disabled} onClick={() => onPick(id)}>Asignar TMDB {id}</Btn>
        ) : (
          <button type="submit" disabled={loading || !query.trim()}
            className="text-xs font-medium px-2.5 py-1 rounded-md border border-neutral-300 bg-white hover:bg-neutral-100 disabled:opacity-40">
            {loading ? 'Buscando…' : 'Buscar'}
          </button>
        )}
      </form>
      {results && (
        <ul className="mt-2 space-y-1.5">
          {results.length === 0 && <li className="text-xs text-neutral-400">Sin resultados.</li>}
          {results.map((c) => (
            <li key={c.id}>
              <Candidate c={c} action={<Btn primary disabled={disabled} onClick={() => onPick(c.id)}>Es esta</Btn>} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Btn({ children, onClick, disabled, primary, title }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; primary?: boolean; title?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md border disabled:opacity-40 shrink-0 ${
        primary ? 'bg-neutral-900 text-white border-neutral-900 hover:bg-neutral-700' : 'bg-white text-neutral-800 border-neutral-300 hover:bg-neutral-100'
      }`}>
      {children}
    </button>
  )
}
