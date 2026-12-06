import Link from 'next/link'
import { ArrowLeft, Play } from 'lucide-react'
import { listRuns } from '@/lib/enrichment/run'
import { startRunAction } from './actions'
import { STATUS_LABELS } from './labels'

export default async function RunsPage() {
  const runs = await listRuns()
  const active = runs.find((r) => r.status === 'running' || r.status === 'reviewing')

  return (
    <div className="max-w-4xl">
      <Link href="/admin/films" className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 mb-4">
        <ArrowLeft size={14} /> Films
      </Link>
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">Corridas TMDB</h1>
          <p className="text-sm text-neutral-500 mt-1 max-w-xl">
            Compara todas las películas con TMDB sin modificar nada. Después revisás las propuestas y aplicás las que quieras.
            Cada corrida aplicada se puede deshacer.
          </p>
        </div>
        <form action={startRunAction}>
          <button
            type="submit"
            disabled={!!active}
            title={active ? `Terminá o descartá la corrida #${active.id} primero` : undefined}
            className="inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Play size={15} /> Nueva corrida
          </button>
        </form>
      </div>

      {active && (
        <p className="mb-4 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
          Hay una corrida abierta:{' '}
          <Link href={`/admin/films/runs/${active.id}`} className="font-semibold underline">#{active.id}</Link>.
          Terminala o descartala antes de empezar otra.
        </p>
      )}

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-600">
            <tr>
              <th className="text-left px-4 py-3 font-semibold">#</th>
              <th className="text-left px-4 py-3 font-semibold">Fecha</th>
              <th className="text-left px-4 py-3 font-semibold">Estado</th>
              <th className="text-left px-4 py-3 font-semibold">Películas</th>
              <th className="text-left px-4 py-3 font-semibold">Propuestas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {runs.map((r) => {
              const n = (kind: string, status?: string) =>
                r.counts.filter((c) => c.kind === kind && (!status || c.status === status)).reduce((a, c) => a + c.n, 0)
              const [label, cls] = STATUS_LABELS[r.status] ?? [r.status, 'bg-neutral-100']
              return (
                <tr key={r.id} className="hover:bg-neutral-50">
                  <td className="px-4 py-3">
                    <Link href={`/admin/films/runs/${r.id}`} className="font-semibold hover:underline">#{r.id}</Link>
                  </td>
                  <td className="px-4 py-3 text-neutral-600">
                    {r.createdAt.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${cls}`}>{label}</span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-neutral-600">{r.processed}/{r.total}</td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {n('match') > 0 && <>{n('match')} TMDB · </>}{n('fill')} rellenos · {n('conflict')} conflictos · {n('issue')} problemas
                    {r.status === 'applied' && <span className="text-green-700"> · {n('match', 'applied') + n('fill', 'applied') + n('conflict', 'applied')} aplicadas</span>}
                  </td>
                </tr>
              )
            })}
            {runs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-neutral-400">Todavía no hay corridas.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
