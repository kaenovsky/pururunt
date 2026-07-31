'use client'
import { useState, useTransition } from 'react'
import { RefreshCw, Wand2, Loader2 } from 'lucide-react'
import type { ImportPlan } from '@/lib/scraper/import'
import {
  runCosmosScraperAction,
  detectLorcaImageAction,
  runLorcaScraperAction,
  parseCacodelphiaAction,
  validateCacodelphiaAction,
  buildCacodelphiaPlanAction,
} from './actions'
import ImportPreview from './ImportPreview'

type Kind = 'cosmos' | 'lorca' | 'cacodelphia'
type CacodelphiaStage = 'parsing' | 'validating' | 'building' | null

const STAGE_LABELS: Record<NonNullable<CacodelphiaStage>, string> = {
  parsing: 'Parseando newsletter…',
  validating: 'Validando con IA (título, rating, sinopsis)…',
  building: 'Comparando contra la base de datos…',
}

export default function ScraperCard({ kind, cinemaName }: { kind: Kind; cinemaName: string }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [imageDetected, setImageDetected] = useState(false)
  const [newsletterHtml, setNewsletterHtml] = useState('')
  const [periodText, setPeriodText] = useState('')
  const [cacoStage, setCacoStage] = useState<CacodelphiaStage>(null)
  const [llmNotes, setLlmNotes] = useState<Record<string, string>>({})

  function run(fn: () => Promise<ImportPlan>) {
    setError(null)
    startTransition(async () => {
      try {
        setPlan(await fn())
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error desconocido')
      }
    })
  }

  function runCacodelphia() {
    setError(null)
    setLlmNotes({})
    startTransition(async () => {
      try {
        setCacoStage('parsing')
        const { scraped, normalizedHtml } = await parseCacodelphiaAction(newsletterHtml, periodText)

        setCacoStage('validating')
        const { movies, notes } = await validateCacodelphiaAction(scraped, normalizedHtml)
        setLlmNotes(notes)

        setCacoStage('building')
        setPlan(await buildCacodelphiaPlanAction(movies))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error desconocido')
      } finally {
        setCacoStage(null)
      }
    })
  }

  function detectImage() {
    setError(null)
    startTransition(async () => {
      try {
        const url = await detectLorcaImageAction()
        if (url) {
          setImageUrl(url)
          setImageDetected(true)
        } else {
          setError('No se pudo detectar la imagen automáticamente. Pegala manualmente abajo.')
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error desconocido')
      }
    })
  }

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-6">
      <h2 className="text-lg font-semibold text-neutral-900 mb-1">{cinemaName}</h2>

      {kind === 'cosmos' && (
        <>
          <p className="text-sm text-neutral-500 mb-4">
            Scrape determinístico del sitio — usa IA sólo como desempate para detectar duplicados dudosos contra la base.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(runCosmosScraperAction)}
            className="inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={16} className={pending ? 'animate-spin' : ''} />
            Sincronizar ahora
          </button>
        </>
      )}

      {kind === 'lorca' && (
        <>
          <p className="text-sm text-neutral-500 mb-4">Detecta la imagen de la cartelera y la analiza con IA.</p>
          <div className="flex gap-2 mb-1">
            <div className="flex-1">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => { setImageUrl(e.target.value); setImageDetected(false) }}
                placeholder="URL de la imagen de la cartelera…"
                className="form-input"
              />
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={detectImage}
              className="px-4 py-2 border border-neutral-300 rounded-md text-sm font-medium hover:bg-neutral-50 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              Auto-detectar
            </button>
          </div>
          {imageDetected && <p className="text-xs text-neutral-400 mb-3">Imagen detectada automáticamente.</p>}
          <button
            type="button"
            disabled={pending || !imageUrl}
            onClick={() => run(() => runLorcaScraperAction(imageUrl))}
            className="mt-3 inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-50"
          >
            <Wand2 size={16} />
            Extraer con IA
          </button>
          {pending && <p className="text-xs text-neutral-400 mt-2 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Analizando imagen con IA…</p>}
        </>
      )}

      {kind === 'cacodelphia' && (
        <>
          <p className="text-sm text-neutral-500 mb-4">
            Pegá el período del newsletter (ej: &quot;del 30 de Julio al 5 de Agosto&quot;) y el cuerpo del mail — podés
            pegar el HTML ya decodificado o el código fuente crudo (&quot;Mostrar original&quot; en Gmail), se decodifica solo.
          </p>
          <input
            value={periodText}
            onChange={(e) => setPeriodText(e.target.value)}
            placeholder="del 30 de Julio al 5 de Agosto"
            className="form-input mb-3"
          />
          <textarea
            value={newsletterHtml}
            onChange={(e) => setNewsletterHtml(e.target.value)}
            rows={8}
            placeholder="Pegá acá el HTML del newsletter o el código fuente crudo del mail…"
            className="form-input resize-none mb-3 font-mono text-xs"
          />
          <button
            type="button"
            disabled={pending || !newsletterHtml.trim() || !periodText.trim()}
            onClick={runCacodelphia}
            className="inline-flex items-center gap-2 bg-neutral-900 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-50"
          >
            <Wand2 size={16} />
            Parsear
          </button>
          {cacoStage && (
            <p className="text-xs text-neutral-500 mt-2 flex items-center gap-1.5">
              <Loader2 size={12} className="animate-spin" />
              {STAGE_LABELS[cacoStage]}
            </p>
          )}
        </>
      )}

      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}

      {plan && (
        <div className="mt-6 border-t border-neutral-200 pt-6">
          <ImportPreview plan={plan} onDone={() => setPlan(null)} llmNotes={llmNotes} />
        </div>
      )}
    </div>
  )
}
