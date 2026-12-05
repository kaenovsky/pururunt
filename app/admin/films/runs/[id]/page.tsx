import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getRun, getRunBreakdown, getProposals, ISSUE_LABELS, type ProposalKind } from '@/lib/enrichment/run'
import { fieldByColumn } from '@/lib/enrichment/compare'
import { STATUS_LABELS } from '../labels'
import RunProgress from './RunProgress'
import RunActions from './RunActions'
import ProposalTable from './ProposalTable'
import IssueList from './IssueList'

const PAGE_SIZE = 50
const KINDS: { kind: ProposalKind; label: string; hint: string }[] = [
  { kind: 'fill', label: 'Rellenos', hint: 'Campos vacíos que TMDB puede completar. Vienen aceptados.' },
  { kind: 'conflict', label: 'Conflictos', hint: 'La base y TMDB dicen cosas distintas. Quedan pendientes, salvo el puntaje (lo define TMDB).' },
  { kind: 'issue', label: 'Problemas', hint: 'Cosas que hay que resolver a mano. No se aplican con la corrida.' },
]

type Params = { kind?: string; key?: string; page?: string }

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
  const kind: ProposalKind = KINDS.some((k) => k.kind === sp.kind) ? (sp.kind as ProposalKind) : 'fill'
  const keysForKind = [...new Set(breakdown.filter((b) => b.kind === kind).map((b) => b.key))]
  const key = sp.key && keysForKind.includes(sp.key) ? sp.key : null
  const page = Math.max(1, Number(sp.page) || 1)
  const { rows, total } = await getProposals(run.id, kind, key, PAGE_SIZE, (page - 1) * PAGE_SIZE)
  const totalPages = Math.ceil(total / PAGE_SIZE)

  const count = (k: string, opts: { key?: string; status?: string[] } = {}) =>
    breakdown
      .filter((b) => b.kind === k && (!opts.key || b.key === opts.key) && (!opts.status || opts.status.includes(b.status)))
      .reduce((a, b) => a + b.n, 0)

  const toApply = count('fill', { status: ['accepted'] }) + count('conflict', { status: ['accepted'] })
  const pendingConflicts = count('conflict', { status: ['pending'] })
  const editable = run.status === 'reviewing'

  const url = (o: Partial<Params>) => {
    const merged = { kind, key: key ?? undefined, ...o }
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

      {/* Kind tabs */}
      <div className="flex gap-1 border-b border-neutral-200 mt-6 mb-4">
        {KINDS.map((k) => {
          const open = count(k.kind, { status: k.kind === 'issue' ? ['pending'] : ['accepted', 'pending'] })
          return (
            <Link
              key={k.kind}
              href={url({ kind: k.kind, key: undefined, page: undefined })}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                kind === k.kind ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-800'
              }`}
            >
              {k.label} <span className="text-xs text-neutral-400 tabular-nums">{count(k.kind)}</span>
              {k.kind === 'issue' && open > 0 && <span className="ml-1 text-xs text-amber-700">({open} abiertos)</span>}
            </Link>
          )
        })}
      </div>
      <p className="text-xs text-neutral-500 mb-3">{KINDS.find((k) => k.kind === kind)!.hint}</p>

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

      {kind === 'issue' ? (
        <IssueList runId={run.id} rows={rows} editable={run.status === 'reviewing' || run.status === 'applied'} />
      ) : (
        <ProposalTable runId={run.id} kind={kind} fieldKey={key} rows={rows} editable={editable} />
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
