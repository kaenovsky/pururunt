'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import Poster from '@/app/components/Poster'
import { fieldByColumn } from '@/lib/enrichment/compare'
import { setProposalStatusAction, bulkStatusAction } from '../actions'

export interface ProposalRow {
  p: {
    id: number
    movieId: number
    field: string | null
    currentValue: unknown
    proposedValue: unknown
    message: string | null
    status: string
    decidedBy?: string | null
  }
  title: string
  posterUrl: string | null
}

interface Props {
  runId: number
  kind: 'match' | 'fill' | 'conflict'
  fieldKey: string | null
  rows: ProposalRow[]
  editable: boolean
}

const DECIDED_BY: Record<string, [string, string]> = {
  rule: ['regla', 'bg-neutral-100 text-neutral-600'],
  ai: ['IA', 'bg-violet-100 text-violet-800'],
  user: ['vos', 'bg-sky-100 text-sky-800'],
}

const STATUS: Record<string, [string, string]> = {
  accepted: ['aceptada', 'text-green-700'],
  pending: ['pendiente', 'text-amber-700'],
  rejected: ['rechazada', 'text-neutral-400'],
  applied: ['aplicada', 'text-green-700'],
}

export default function ProposalTable({ runId, kind, fieldKey, rows, editable }: Props) {
  const [pending, startTransition] = useTransition()
  // Optimistic status overrides while the server action runs.
  const [overrides, setOverrides] = useState<Record<number, string>>({})
  const statusOf = (r: ProposalRow) => overrides[r.p.id] ?? r.p.status
  // Keep decided rows on screen (e.g. with "solo pendientes") until the page/filter changes;
  // the parent remounts this component with a new key then.
  const [initial] = useState(rows)
  const fresh = new Map(rows.map((r) => [r.p.id, r]))
  const shown = initial.map((r) => fresh.get(r.p.id) ?? r)

  function toggle(r: ProposalRow) {
    const next = statusOf(r) === 'accepted' ? 'rejected' : 'accepted'
    setOverrides((o) => ({ ...o, [r.p.id]: next }))
    startTransition(() => setProposalStatusAction(runId, [r.p.id], next))
  }

  function bulk(status: 'accepted' | 'rejected') {
    setOverrides(Object.fromEntries(shown.map((r) => [r.p.id, status])))
    startTransition(async () => {
      await bulkStatusAction(runId, kind, fieldKey, status)
      setOverrides({})
    })
  }

  const scope = fieldKey ? `“${fieldByColumn(fieldKey)?.label ?? fieldKey}”` : 'de esta pestaña'

  return (
    <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
      {editable && shown.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-neutral-50 border-b border-neutral-200">
          <p className="text-xs text-neutral-500">Acciones sobre todas las propuestas {scope} (todas las páginas):</p>
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={() => bulk('accepted')}
              className="text-xs font-medium px-2.5 py-1 rounded-md border border-green-200 text-green-800 bg-white hover:bg-green-50 disabled:opacity-40">
              Aceptar todas
            </button>
            <button type="button" disabled={pending} onClick={() => bulk('rejected')}
              className="text-xs font-medium px-2.5 py-1 rounded-md border border-neutral-300 text-neutral-700 bg-white hover:bg-neutral-100 disabled:opacity-40">
              Rechazar todas
            </button>
          </div>
        </div>
      )}
      <table className="w-full text-xs">
        <thead className="text-neutral-500 border-b border-neutral-200">
          <tr>
            <th className="w-10 px-3 py-2" />
            <th className="text-left px-3 py-2 font-semibold">Película</th>
            {kind !== 'match' && <th className="text-left px-3 py-2 font-semibold">Campo</th>}
            {kind !== 'fill' && <th className="text-left px-3 py-2 font-semibold">Actual</th>}
            <th className="text-left px-3 py-2 font-semibold">TMDB</th>
            <th className="text-left px-3 py-2 font-semibold">Estado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {shown.map((r) => {
            const st = statusOf(r)
            const field = fieldByColumn(r.p.field ?? '')
            const canToggle = editable && st !== 'applied'
            const [stLabel, stCls] = STATUS[st] ?? [st, '']
            return (
              <tr key={r.p.id} className={st === 'rejected' ? 'opacity-50' : ''}>
                <td className="px-3 py-2 align-top">
                  {canToggle && (
                    <input type="checkbox" checked={st === 'accepted'} onChange={() => toggle(r)}
                      className="h-4 w-4 accent-neutral-900" aria-label={`Aceptar ${field?.label} de ${r.title}`} />
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  <div className="flex items-start gap-2">
                    <Poster src={r.posterUrl} alt="" loading="lazy" className="w-7 aspect-2/3 rounded object-cover border border-neutral-200 shrink-0" />
                    <Link href={`/admin/films/${r.p.movieId}`} target="_blank" className="font-medium text-neutral-900 hover:underline leading-tight">
                      {r.title}
                    </Link>
                  </div>
                </td>
                {kind !== 'match' && <td className="px-3 py-2 align-top whitespace-nowrap font-medium">{field?.label ?? r.p.field}</td>}
                {kind !== 'fill' && (
                  <td className="px-3 py-2 align-top max-w-60">
                    {kind === 'match' ? <TmdbLink v={r.p.currentValue} /> : <Value v={r.p.currentValue} image={field?.image} />}
                  </td>
                )}
                <td className="px-3 py-2 align-top max-w-72">
                  {kind === 'match' ? <TmdbLink v={r.p.proposedValue} /> : <Value v={r.p.proposedValue} image={field?.image} />}
                  {r.p.message && <p className={`mt-1 text-[11px] ${st === 'pending' ? 'text-amber-700' : 'text-neutral-500'}`}>{r.p.message}</p>}
                </td>
                <td className="px-3 py-2 align-top">
                  <span className={`font-semibold ${stCls}`}>{stLabel}</span>
                  {r.p.decidedBy && DECIDED_BY[r.p.decidedBy] && (
                    <span className={`ml-1 px-1 py-px rounded text-[10px] font-semibold ${DECIDED_BY[r.p.decidedBy][1]}`}>{DECIDED_BY[r.p.decidedBy][0]}</span>
                  )}
                </td>
              </tr>
            )
          })}
          {shown.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-neutral-400">Nada por acá.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function TmdbLink({ v }: { v: unknown }) {
  if (v == null || v === '') return <span className="text-neutral-400">sin TMDB</span>
  return (
    <a href={`https://www.themoviedb.org/movie/${v}`} target="_blank" rel="noopener noreferrer" className="underline tabular-nums">
      {String(v)}
    </a>
  )
}

function Value({ v, image }: { v: unknown; image?: boolean }) {
  const s = v == null ? '' : String(v)
  if (!s.trim()) return <span className="text-neutral-300">—</span>
  if (image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={s} alt="" loading="lazy" className="w-10 h-14 object-cover rounded border border-neutral-200" />
  }
  return <span className="line-clamp-3 break-words">{s}</span>
}
