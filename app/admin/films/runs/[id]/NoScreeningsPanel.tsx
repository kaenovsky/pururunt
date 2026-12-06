'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CalendarX, ChevronDown } from 'lucide-react'
import Poster from '@/app/components/Poster'
import ConfirmButton from '@/app/admin/components/ConfirmButton'
import { deleteNoScreeningFilmsAction } from '../actions'

interface Film {
  id: number
  title: string
  tmdbId: number | null
  manualEdit: boolean | null
  posterUrl: string | null
  createdAt: Date | null
}

/** Films with no screenings at all: never shown on the site, almost always junk or duplicates. */
export default function NoScreeningsPanel({ runId, films }: { runId: number; films: Film[] }) {
  const [open, setOpen] = useState(false)
  // Hand-edited films start unchecked: they may be loaded ahead of their screenings.
  const [selected, setSelected] = useState(() => new Set(films.filter((f) => !f.manualEdit).map((f) => f.id)))
  const toggle = (id: number) => setSelected((s) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const chosen = films.filter((f) => selected.has(f.id))

  return (
    <div className="mt-4 rounded-xl border border-red-200 bg-red-50/50">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-red-900">
          <CalendarX size={16} /> {films.length} {films.length === 1 ? 'película sin funciones' : 'películas sin funciones'}
          <span className="font-normal text-red-800">: no se muestran en ningún lado; casi siempre son basura o cargas duplicadas</span>
        </span>
        <ChevronDown size={16} className={`text-red-800 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="px-4 pb-4">
          <ul className="divide-y divide-red-100 bg-white rounded-lg border border-red-100">
            {films.map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} className="h-4 w-4 accent-red-600" aria-label={`Borrar ${f.title}`} />
                <Poster src={f.posterUrl} alt="" loading="lazy" className="w-7 aspect-2/3 rounded object-cover border border-neutral-200 shrink-0" />
                <Link href={`/admin/films/${f.id}`} target="_blank" className="text-sm text-neutral-900 hover:underline flex-1 min-w-0 truncate">{f.title}</Link>
                {f.manualEdit && <span className="px-1.5 py-px rounded text-[10px] font-semibold bg-sky-50 text-sky-800">editada a mano</span>}
                <span className="text-[11px] text-neutral-500 whitespace-nowrap">
                  {f.tmdbId ? `TMDB ${f.tmdbId}` : 'sin TMDB'}
                  {f.createdAt && ` · cargada ${new Date(f.createdAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}`}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3 mt-3">
            <p className="text-xs text-red-900/80">Las editadas a mano vienen desmarcadas: pueden estar cargadas antes de sus funciones.</p>
            <ConfirmButton
              tone="danger"
              disabled={chosen.length === 0}
              title={`¿Borrar ${chosen.length} ${chosen.length === 1 ? 'película' : 'películas'}?`}
              confirmLabel="Borrar"
              body={
                <>
                  <p className="mb-2">Se borran estas fichas. No se puede deshacer (tenés el backup local).</p>
                  <ul className="text-xs text-neutral-600 list-disc pl-4 max-h-48 overflow-auto">
                    {chosen.map((f) => <li key={f.id}>{f.title}</li>)}
                  </ul>
                  <p className="mt-2 text-xs text-neutral-500">Si alguna recibió funciones mientras tanto, no se borra.</p>
                </>
              }
              action={() => deleteNoScreeningFilmsAction(runId, chosen.map((f) => f.id))}
              className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-40"
            >
              Borrar {chosen.length} seleccionadas
            </ConfirmButton>
          </div>
        </div>
      )}
    </div>
  )
}
