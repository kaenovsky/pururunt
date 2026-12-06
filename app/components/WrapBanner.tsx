import Link from 'next/link'

/** Featured announcement for the yearly wrap, shown above the hero on the home page. */
export default function WrapBanner() {
  return (
    <div className="relative overflow-hidden bg-zinc-950 text-white border-b border-amber-900/40">
      <div
        className="absolute inset-0 opacity-80"
        style={{
          background:
            'radial-gradient(60% 140% at 0% 50%, #D9770699 0%, transparent 70%), radial-gradient(50% 140% at 100% 50%, #7C3AED77 0%, transparent 70%)',
        }}
      />
      <div className="relative max-w-7xl mx-auto px-4 py-4 md:py-5 flex items-center justify-between gap-4">
        <p className="font-black text-xl md:text-3xl tracking-tight leading-none">wrapcito 2026</p>
        <Link
          href="/wrap"
          className="group shrink-0 inline-flex items-center gap-2 rounded-full bg-white text-black text-base md:text-lg font-black px-5 md:px-7 py-2.5 md:py-3 shadow-lg transition hover:bg-amber-200 hover:scale-[1.03]"
        >
          <span className="text-xl md:text-2xl transition-transform duration-500 group-hover:rotate-12" aria-hidden>🌯</span>
          Ver el wrap
        </Link>
      </div>
    </div>
  )
}
