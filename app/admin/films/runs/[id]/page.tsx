import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getRun, getRunBreakdown, getProposals, getMatchReview, getNoScreeningFilms, getFilmSummaries, ISSUE_LABELS, type ProposalKind } from '@/lib/enrichment/run'
import { fieldByColumn } from '@/lib/enrichment/compare'
import { STATUS_LABELS } from '../labels'
import RunProgress from './RunProgress'
import RunActions from './RunActions'
import ProposalTable from './ProposalTable'
import IssueList from './IssueList'
import MatchReview, { type MatchItem } from './MatchReview'
import NoScreeningsPanel from './NoScreeningsPanel'

const PAGE_SIZE = 50
const KINDS: { kind: ProposalKind; label: string; hint: string }[] = [
  { kind: 'match', label: 'TMDB', hint: 'Pelis sin TMDB o con un TMDB que parecía otra. Las seguras ya vienen aceptadas; las pendientes son preguntas: "¿es esta?" o "¿confirmás que no está?". Si no tiene funciones, casi seguro es basura: borrala.' },
  { kind: 'fill', label: 'Rellenos', hint: 'Campos vacíos que TMDB puede completar.' },
  { kind: 'conflict', label: 'Conflictos', hint: 'La base y TMDB dicen cosas distintas. Cada uno viene decidido por una regla, con el motivo abajo.' },
  { kind: 'issue', label: 'Problemas', hint: 'Lo que la corrida no puede resolver sola. Duplicados: fusioná la repetida en la que tiene más funciones. El resto se completa en la ficha; "Ignorar" lo saca de la lista sin cambiar nada.' },
]

type Params = { kind?: string; key?: string; page?: string; pending?: string }

const keyLabel = (kind: ProposalKind, key: string) =>
  kind === 'issue' ? (ISSUE_LABELS as Record<string, string>)[key] ?? key : fieldByColumn(key)?.label ?? key

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const { id } = await params
  const sp = await searchParams
  const run = await getRun(Number(id))
  if (!run) notFound()

  const [label, cls] = STATUS_LABELS[run.status] ?? [run.status, 'bg-neutral-100']
  const header = (
    <>
      <Link href="/admin/films/runs" className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 mb-4">
        <ArrowLeft size={14} /> Corridas
      </Link>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-neutral-900">Corrida #{run.id}</h1>
        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${cls}`}>{label}</span>
        <span className="text-sm text-neutral-500">
          {run.createdAt.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}
        </span>
      </div>
    </>
  )

  if (run.status === 'running') {
    return (
      <div className="max-w-5xl">
        {header}
        <RunProgress runId={run.id} processed={run.processed} total={run.total} />
      </div>
    )
  }

  const breakdown = await getRunBreakdown(run.id)
  const firstWithRows = KINDS.find((k) => breakdown.some((b) => b.kind === k.kind))?.kind ?? 'fill'
  const kind: ProposalKind = KINDS.some((k) => k.kind === sp.kind) ? (sp.kind as ProposalKind) : firstWithRows
  const onlyPending = sp.pending === '1'
  const keysForKind = [...new Set(breakdown.filter((b) => b.kind === kind).map((b) => b.key))]
  const key = sp.key && keysForKind.includes(sp.key) ? sp.key : null
  const page = Math.max(1, Number(sp.page) || 1)
  const { rows, total } = await getProposals(run.id, kind, key, PAGE_SIZE, (page - 1) * PAGE_SIZE, onlyPending)
  const totalPages = Math.ceil(total / PAGE_SIZE)

  let matchItems: MatchItem[] = []
  if (kind === 'match') {
    const idOf = (v: unknown) => (v == null || v === '' ? null : Number(v))
    const review = await getMatchReview(run.id, rows.map((r) => r.p.movieId), rows.map((r) => idOf(r.p.proposedValue)).filter((x): x is number => x != null))
    matchItems = rows.map((r) => ({
      proposalId: r.p.id, movieId: r.p.movieId, title: r.title, posterUrl: r.posterUrl,
      status: r.p.status, decidedBy: r.p.decidedBy, message: r.p.message,
      currentTmdbId: idOf(r.p.currentValue), proposedId: idOf(r.p.proposedValue),
      proposed: review.tmdb.get(idOf(r.p.proposedValue) ?? -1) ?? null,
      film: review.films.get(r.p.movieId) ?? null,
      sameTmdb: (review.sameTmdb.get(idOf(r.p.proposedValue) ?? -1) ?? []).filter((o) => o.id !== r.p.movieId),
    }))
  }
  const listKey = `${kind}-${key}-${page}-${onlyPending}`
  const summaries = kind === 'issue'
    ? await getFilmSummaries([...new Set(rows.flatMap((r) => [r.p.movieId, ...(((r.p.proposedValue ?? {}) as { movieIds?: number[] }).movieIds ?? [])]))])
    : new Map<number, { title: string; screenings: number }>()
  const noScreenings = run.status === 'reviewing' || run.status === 'applied' ? await getNoScreeningFilms(run.id) : []

  const count = (k: string, opts: { key?: string; status?: string[] } = {}) =>
    breakdown
      .filter((b) => b.kind === k && (!opts.key || b.key === opts.key) && (!opts.status || opts.status.includes(b.status)))
      .reduce((a, b) => a + b.n, 0)

  const toApply = ['match', 'fill', 'conflict'].reduce((a, k) => a + count(k, { status: ['accepted'] }), 0)
    + count('issue', { key: 'dirty_title', status: ['accepted'] }) + count('issue', { key: 'fragile_poster', status: ['accepted'] })
  const pendingConflicts = ['match', 'fill', 'conflict'].reduce((a, k) => a + count(k, { status: ['pending'] }), 0)
  const editable = run.status === 'reviewing'

  const url = (o: Partial<Params>) => {
    const merged = { kind, key: key ?? undefined, pending: onlyPending ? '1' : undefined, ...o }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) if (v) qs.set(k, String(v))
    return `/admin/films/runs/${run.id}?${qs}`
  }

  return (
    <div className="max-w-5xl">
      {header}

      <RunActions
        runId={run.id}
        status={run.status}
        toApply={toApply}
        pendingConflicts={pendingConflicts}
        films={run.processed}
      />

      {noScreenings.length > 0 && <NoScreeningsPanel runId={run.id} films={noScreenings} />}

      {/* Kind tabs */}
      <div className="flex gap-1 border-b border-neutral-200 mt-6 mb-4">
        {KINDS.map((k) => {
          const open = count(k.kind, { status: ['pending'] })
          return (
            <Link
              key={k.kind}
              href={url({ kind: k.kind, key: undefined, page: undefined })}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                kind === k.kind ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-800'
              }`}
            >
              {k.label} <span className="text-xs text-neutral-400 tabular-nums">{count(k.kind)}</span>
              {open > 0 && <span className="ml-1 text-xs text-amber-700">({open} pendientes)</span>}
            </Link>
          )
        })}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <p className="text-xs text-neutral-500 max-w-2xl">{KINDS.find((k) => k.kind === kind)!.hint}</p>
        <Link href={url({ pending: onlyPending ? undefined : '1', page: undefined })}
          className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border ${onlyPending ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'}`}>
          Solo pendientes ({count(kind, { status: ['pending'] })})
        </Link>
      </div>

      {/* Field / issue chips */}
      {keysForKind.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4">
          <Link
            href={url({ key: undefined, page: undefined })}
            className={`px-3 py-1 rounded-full text-xs font-medium border ${!key ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'}`}
          >
            Todos <span className="opacity-60">{count(kind)}</span>
          </Link>
          {keysForKind.map((k) => (
            <Link
              key={k}
              href={url({ key: key === k ? undefined : k, page: undefined })}
              className={`px-3 py-1 rounded-full text-xs font-medium border ${key === k ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'}`}
            >
              {keyLabel(kind, k)} <span className="opacity-60">{count(kind, { key: k })}</span>
            </Link>
          ))}
        </div>
      )}

      {kind === 'match' ? (
        <MatchReview key={listKey} runId={run.id} runStatus={run.status} items={matchItems} />
      ) : kind === 'issue' ? (
        <IssueList key={listKey} runId={run.id} rows={rows} editable={run.status === 'reviewing' || run.status === 'applied'} films={Object.fromEntries(summaries)} />
      ) : (
        <ProposalTable key={listKey} runId={run.id} kind={kind} fieldKey={key} rows={rows} editable={editable} />
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 text-sm text-neutral-500">
          <span>{total} propuestas — página {page} de {totalPages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={url({ page: String(page - 1) })} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50">Anterior</Link>}
            {page < totalPages && <Link href={url({ page: String(page + 1) })} className="px-3 py-1 border border-neutral-300 rounded hover:bg-neutral-50">Siguiente</Link>}
          </div>
        </div>
      )}
    </div>
  )
}
