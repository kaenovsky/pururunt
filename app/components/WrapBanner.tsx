import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

/** Featured announcement for the yearly wrap, shown above the hero on the home page. */
export default function WrapBanner() {
  return (
    <Link
      href="/wrap"
      className="group relative block overflow-hidden bg-zinc-950 text-white border-b border-amber-900/40"
    >
      <div
        className="absolute inset-0 opacity-80 transition-opacity group-hover:opacity-100"
        style={{
          background:
            'radial-gradient(60% 140% at 0% 50%, #D9770699 0%, transparent 70%), radial-gradient(50% 140% at 100% 50%, #7C3AED77 0%, transparent 70%)',
        }}
      />
      <div className="relative max-w-7xl mx-auto px-4 py-4 md:py-5 flex items-center gap-4">
        <span className="text-3xl md:text-4xl transition-transform duration-500 group-hover:rotate-12" aria-hidden>
          🌯
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-300">Nuevo</p>
          <p className="font-black text-lg md:text-2xl tracking-tight leading-tight">
            foquito 2026 envuelto
            <span className="hidden sm:inline font-medium text-white/70 text-base md:text-lg">
              {' '}· el año en los cines chiquitos
            </span>
          </p>
        </div>
        <span className="shrink-0 inline-flex items-center gap-2 rounded-full bg-white text-black text-sm font-bold px-4 py-2 transition group-hover:bg-amber-200">
          Ver <span className="hidden sm:inline">el wrap</span>
          <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  )
}
