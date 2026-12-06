'use client'
import { CheckCircle2, Undo2, Trash2 } from 'lucide-react'
import ConfirmButton from '@/app/admin/components/ConfirmButton'
import { applyRunAction, revertRunAction, discardRunAction } from '../actions'

interface Props {
  runId: number
  status: string
  toApply: number
  pendingConflicts: number
  films: number
}

export default function RunActions({ runId, status, toApply, pendingConflicts, films }: Props) {
  if (status === 'reviewing') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-neutral-200 px-4 py-3">
        <p className="text-sm text-neutral-700">
          <strong className="tabular-nums">{toApply}</strong> cambios aceptados sobre {films} películas comparadas.
          {pendingConflicts > 0 && (
            <span className="text-amber-700"> {pendingConflicts} conflictos sin decidir (no se aplican).</span>
          )}
        </p>
        <div className="flex gap-2">
          <ConfirmButton
            title={`Descartar la corrida #${runId}`}
            body={<p>Se borran todas sus propuestas. Las películas no se tocan.</p>}
            confirmLabel="Descartar"
            tone="danger"
            action={() => discardRunAction(runId)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 border border-neutral-300 rounded-md px-3 py-2 hover:bg-neutral-50"
          >
            <Trash2 size={15} /> Descartar
          </ConfirmButton>
          <ConfirmButton
            title={`Aplicar la corrida #${runId}`}
            body={
              <>
                <p>
                  Se escriben <strong>{toApply} cambios</strong> en la base y todas las películas comparadas quedan marcadas como revisadas.
                  {pendingConflicts > 0 && ` Los ${pendingConflicts} conflictos pendientes no se aplican.`}
                </p>
                <p>Se puede deshacer desde esta misma página.</p>
                <p className="text-xs bg-neutral-50 border border-neutral-200 rounded-md px-2 py-1.5">
                  Si querés un backup completo antes: <code className="font-mono">npm run db:backup</code>
                </p>
              </>
            }
            confirmLabel="Aplicar"
            action={async () => {
              const r = await applyRunAction(runId)
              return `Listo: ${r.changedFields} campos actualizados en ${r.films} películas.` +
                (r.skippedStale ? ` ${r.skippedStale} no se aplicaron porque el campo cambió después de la corrida.` : '')
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-white bg-neutral-900 rounded-md px-3 py-2 hover:bg-neutral-700"
          >
            <CheckCircle2 size={15} /> Aplicar
          </ConfirmButton>
        </div>
      </div>
    )
  }

  if (status === 'applied') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 bg-green-50 rounded-xl border border-green-200 px-4 py-3">
        <p className="text-sm text-green-800">Corrida aplicada. Los problemas de la pestaña “Problemas” se pueden seguir resolviendo.</p>
        <ConfirmButton
          title={`Deshacer la corrida #${runId}`}
          body={
            <>
              <p>Cada campo que cambió esta corrida vuelve a su valor anterior.</p>
              <p>Si algún campo se editó después a mano, se respeta y no se toca.</p>
            </>
          }
          confirmLabel="Deshacer"
          tone="danger"
          action={async () => {
            const r = await revertRunAction(runId)
            return `Listo: ${r.restored} campos restaurados.` + (r.kept ? ` ${r.kept} se dejaron como estaban porque se editaron después.` : '')
          }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700 border border-red-200 bg-white rounded-md px-3 py-2 hover:bg-red-50"
        >
          <Undo2 size={15} /> Deshacer corrida
        </ConfirmButton>
      </div>
    )
  }

  if (status === 'reverted') {
    return <p className="text-sm text-neutral-500 bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3">Esta corrida se deshizo.</p>
  }
  return null
}
