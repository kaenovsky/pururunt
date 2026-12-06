'use client'
import { useRef, useState, useTransition, type ReactNode } from 'react'

interface Props {
  /** Button content */
  children: ReactNode
  title: string
  body: ReactNode
  confirmLabel: string
  tone?: 'default' | 'danger'
  className?: string
  disabled?: boolean
  /** May return a message to show after success (the modal then stays open with it) */
  action: () => Promise<string | void>
}

/** Button that asks for confirmation in a modal before running a server action. */
export default function ConfirmButton({ children, title, body, confirmLabel, tone = 'default', className, disabled, action }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  function open() {
    setError(null)
    setDone(null)
    dialogRef.current?.showModal()
  }
  function close() {
    if (!pending) dialogRef.current?.close()
  }
  function run() {
    setError(null)
    startTransition(async () => {
      try {
        const msg = await action()
        if (msg) setDone(msg)
        else dialogRef.current?.close()
      } catch (e) {
        if (e && typeof e === 'object' && 'digest' in e && String(e.digest).startsWith('NEXT_')) throw e
        setError(e instanceof Error ? e.message : 'Algo salió mal')
      }
    })
  }

  const confirmCls = tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-neutral-900 hover:bg-neutral-700'

  return (
    <>
      <button type="button" onClick={open} disabled={disabled || pending} className={className}>
        {children}
      </button>
      <dialog
        ref={dialogRef}
        onCancel={(e) => { if (pending) e.preventDefault() }}
        onClick={(e) => { if (e.target === dialogRef.current) close() }}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl p-0 shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
      >
        <div className="p-5 text-left">
          <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
          <div className="mt-2 text-sm text-neutral-600 space-y-2">{done ? <p className="text-green-700">{done}</p> : body}</div>
          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            {done ? (
              <button type="button" onClick={close} autoFocus
                className="px-3.5 py-2 text-sm font-medium text-white bg-neutral-900 rounded-md hover:bg-neutral-700">
                Listo
              </button>
            ) : (
              <>
                <button type="button" onClick={close} disabled={pending} autoFocus
                  className="px-3.5 py-2 text-sm font-medium text-neutral-700 border border-neutral-300 rounded-md hover:bg-neutral-50 disabled:opacity-40">
                  Cancelar
                </button>
                <button type="button" onClick={run} disabled={pending}
                  className={`px-3.5 py-2 text-sm font-medium text-white rounded-md disabled:opacity-60 ${confirmCls}`}>
                  {pending ? 'Procesando…' : confirmLabel}
                </button>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  )
}
