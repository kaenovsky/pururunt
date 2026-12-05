'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Check, X, ExternalLink } from 'lucide-react'
import Poster from '@/app/components/Poster'
import { ISSUE_LABELS } from '@/lib/enrichment/issue-labels'
import { assignTmdbAction, applyCleanTitleAction, dismissIssueAction } from '../actions'
import type { ProposalRow } from './ProposalTable'

type IssueRow = ProposalRow & { p: ProposalRow['p'] & { issueCode: string | null } }

interface Candidate {
  id: number
  title: string
  originalTitle: string | null
  year: string | null
  posterUrl: string | null
}

export default function IssueList({ runId, rows, editable }: { runId: number; rows: IssueRow[]; editable: boolean }) {
  if (rows.length === 0) {
    return <p className="bg-white rounded-xl border border-neutral-200 px-4 py-10 text-center text-sm text-neutral-400">Sin problemas. 🎉</p>
  }
  return (
    <ul className="space-y-2">
      {rows.map((r) => <Issue key={r.p.id} runId={runId} row={r} editable={editable} />)}
    </ul>
  )
}

function Issue({ runId, row, editable }: { runId: number; row: IssueRow; editable: boolean }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { p } = row
  const open = p.status === 'pending'
  const data = (p.proposedValue ?? {}) as { candidates?: Candidate[]; title?: string; movieIds?: number[] }
  // Issues stay actionable after the run is applied; only a reverted/cancelled run is read-only.
  const canAct = open && editable !== false

  function run(fn: () => Promise<{ ok: true } | { error: string } | void>) {
    setError(null)
    startTransition(async () => {
      const res = await fn()
      if (res && 'error' in res) setError(res.error)
    })
  }

  return (
    <li className={`bg-white rounded-xl border border-neutral-200 p-3 ${open ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-3">
        <Poster src={row.posterUrl} alt="" loading="lazy" className="w-9 aspect-2/3 rounded object-cover border border-neutral-200 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/films/${p.movieId}`} target="_blank" className="text-sm font-semibold text-neutral-900 hover:underline">
              {row.title}
            </Link>
            <span className="px-1.5 py-px rounded text-[10px] font-semibold bg-amber-50 text-amber-800">
              {(ISSUE_LABELS as Record<string, string>)[p.issueCode ?? ''] ?? p.issueCode}
            </span>
            {p.status === 'applied' && <span className="inline-flex items-center gap-0.5 text-[11px] text-green-700"><Check size={12} /> resuelto</span>}
            {p.status === 'rejected' && <span className="text-[11px] text-neutral-400">descartado</span>}
          </div>
          {p.message && <p className="text-xs text-neutral-500 mt-0.5">{p.message}</p>}

          {canAct && p.issueCode === 'no_tmdb' && !!data.candidates?.length && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {data.candidates.map((c) => (
                <li key={c.id} className="flex items-center gap-2 border border-neutral-200 rounded-md p-1.5 pr-2">
                  <Poster src={c.posterUrl} alt="" loading="lazy" className="w-8 aspect-2/3 rounded object-cover" />
                  <div className="text-[11px] leading-tight max-w-40">
                    <p className="font-semibold truncate">{c.title}</p>
                    <p className="text-neutral-500 truncate">{c.year ?? 's/f'}{c.originalTitle && c.originalTitle !== c.title ? ` · ${c.originalTitle}` : ''}</p>
                    <a href={`https://www.themoviedb.org/movie/${c.id}`} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-neutral-400 hover:text-neutral-700">
                      TMDB <ExternalLink size={10} />
                    </a>
                  </div>
                  <button type="button" disabled={pending} onClick={() => run(() => assignTmdbAction(runId, p.id, c.id))}
                    className="text-[11px] font-semibold text-white bg-neutral-900 hover:bg-neutral-700 rounded px-2 py-1 disabled:opacity-40">
                    Asignar
                  </button>
                </li>
              ))}
            </ul>
          )}

          {canAct && p.issueCode === 'dirty_title' && data.title && (
            <button type="button" disabled={pending} onClick={() => run(() => applyCleanTitleAction(runId, p.id))}
              className="mt-2 text-xs font-medium text-neutral-800 border border-neutral-300 rounded-md px-2.5 py-1 hover:bg-neutral-50 disabled:opacity-40">
              Usar “{data.title}”
            </button>
          )}

          {p.issueCode === 'duplicate_tmdb' && !!data.movieIds?.length && (
            <p className="mt-1 text-xs">
              Ver: {data.movieIds.map((id, i) => (
                <span key={id}>{i > 0 && ', '}<Link href={`/admin/films/${id}`} target="_blank" className="underline">#{id}</Link></span>
              ))}
            </p>
          )}

          {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
        </div>

        {canAct && (
          <div className="flex items-center gap-1 shrink-0">
            <Link href={`/admin/films/${p.movieId}`} target="_blank"
              className="text-xs text-neutral-500 hover:text-neutral-900 px-2 py-1">Editar ficha</Link>
            <button type="button" disabled={pending} onClick={() => run(() => dismissIssueAction(runId, p.id))}
              title="Descartar" aria-label="Descartar"
              className="p-1 text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 rounded disabled:opacity-40">
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </li>
  )
}
