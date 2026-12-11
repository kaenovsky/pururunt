import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import Poster from './Poster'
import { monthYear } from '@/lib/screened'

export interface ArchiveTeaserData {
  total: number
  since: string | null
  /** Films that recently left the cartelera */
  recent: { id: number; title: string; poster: string | null }[]
}

/** Invitation to the archive at the end of the cartelera. */
export default function ArchiveTeaser({ total, since, recent }: ArchiveTeaserData) {
  if (total === 0) return null
  return (
    <section className="mt-6 overflow-hidden rounded-xl bg-zinc-950 text-white">
      <div className="flex flex-col md:flex-row md:items-center">
        <div className="p-6 md:p-10 md:w-2/5 shrink-0">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Archivo</p>
          <h2 className="mt-3 text-2xl md:text-3xl font-black leading-tight">¿Te perdiste alguna?</h2>
          <p className="mt-3 text-sm text-white/70 leading-relaxed">
            {total} películas pasaron por las salas{since && <> desde {monthYear(since, true)}</>}. Cine de autor, clásicos y rarezas,
            elegidas por los cines.
          </p>
          <Link href="/films" className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-amber-200 transition-colors">
            Explorar el archivo <ArrowRight size={16} />
          </Link>
        </div>
        <ul className="grid grid-cols-5 gap-2 p-6 pt-0 md:p-6 md:pl-0 flex-1" aria-label="Películas que pasaron hace poco">
          {recent.map((f, i) => (
            <li key={f.id} className={i >= 5 ? 'hidden md:block' : ''}>
              <Link href={`/film/${f.id}`} className="block aspect-2/3 rounded-sm overflow-hidden bg-zinc-800 opacity-80 hover:opacity-100 transition-opacity">
                <Poster src={f.poster} alt={f.title} loading="lazy" className="w-full h-full object-cover" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
