'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pause, Play } from 'lucide-react'
import { processBatchAction } from '../actions'

/** Drives the run from the browser, one batch per request, so no request hits Vercel's time limit. */
export default function RunProgress({ runId, processed: initialProcessed, total: initialTotal }: { runId: number; processed: number; total: number }) {
  const router = useRouter()
  const [processed, setProcessed] = useState(initialProcessed)
  const [total, setTotal] = useState(initialTotal)
  const [running, setRunning] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const runningRef = useRef(running)
  useEffect(() => {
    runningRef.current = running
  }, [running])

  useEffect(() => {
    if (!running) return
    let cancelled = false
    ;(async () => {
      while (!cancelled && runningRef.current) {
        try {
          const res = await processBatchAction(runId)
          if (cancelled) return
          setProcessed(res.processed)
          setTotal(res.total)
          if (res.done) {
            router.refresh()
            return
          }
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Error procesando el lote')
          setRunning(false)
          return
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [running, runId, router])

  const pct = total ? Math.min(100, (processed / total) * 100) : 0

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-6">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-medium text-neutral-800">
          {running ? 'Comparando con TMDB…' : 'En pausa'}{' '}
          <span className="text-neutral-500 tabular-nums">{processed}/{total}</span>
        </p>
        <button
          type="button"
          onClick={() => { setError(null); setRunning((r) => !r) }}
          className="inline-flex items-center gap-1.5 text-xs font-medium border border-neutral-300 rounded-md px-2.5 py-1.5 hover:bg-neutral-50"
        >
          {running ? <><Pause size={13} /> Pausar</> : <><Play size={13} /> Seguir</>}
        </button>
      </div>
      <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
        <div className="h-full bg-neutral-900 transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-neutral-400 mt-3">
        No se modifica ninguna película: solo se generan propuestas. Si cerrás la página, la corrida queda en pausa y la podés retomar.
      </p>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  )
}
