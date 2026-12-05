'use client'
import { useRef, useState, useTransition } from 'react'
import { Trash2, AlertTriangle } from 'lucide-react'

interface Props {
  action: () => Promise<void>
  /** Question shown in the confirmation modal */
  confirm: string
}

/** Trash button with a confirmation modal (native <dialog>: focus trap + Esc for free). */
export default function DeleteButton({ action, confirm: confirmMsg }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function open() {
    setError(null)
    dialogRef.current?.showModal()
  }

  function close() {
    if (!pending) dialogRef.current?.close()
  }

  function confirmDelete() {
    setError(null)
    startTransition(async () => {
      try {
        await action()
        dialogRef.current?.close()
      } catch (e) {
        // Let Next's redirect()/notFound() signals through instead of showing them as errors.
        if (e && typeof e === 'object' && 'digest' in e && String(e.digest).startsWith('NEXT_')) throw e
        setError(e instanceof Error ? e.message : 'No se pudo eliminar')
      }
    })
  }

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={open}
        aria-label="Eliminar"
        className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-40"
      >
        <Trash2 size={15} />
      </button>

      <dialog
        ref={dialogRef}
        onCancel={(e) => { if (pending) e.preventDefault() }}
        onClick={(e) => { if (e.target === dialogRef.current) close() }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl p-0 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
      >
        <div className="p-5">
          <div className="flex gap-3">
            <div className="shrink-0 w-9 h-9 rounded-full bg-red-50 text-red-600 flex items-center justify-center">
              <AlertTriangle size={18} />
            </div>
            <div className="min-w-0 text-left">
              <h2 className="text-base font-semibold text-neutral-900">Eliminar</h2>
              <p className="mt-1 text-sm text-neutral-600 break-words whitespace-normal">{confirmMsg}</p>
              <p className="mt-1 text-xs text-neutral-400">No se puede deshacer.</p>
              {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={pending}
              autoFocus
              className="px-3.5 py-2 text-sm font-medium text-neutral-700 border border-neutral-300 rounded-md hover:bg-neutral-50 disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={pending}
              className="px-3.5 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-60"
            >
              {pending ? 'Eliminando…' : 'Eliminar'}
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
