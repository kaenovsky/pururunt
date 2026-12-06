import Link from 'next/link'

/** Slim announcement bar for the yearly wrap, above the navbar on the home page. */
export default function WrapBanner() {
  return (
    <div className="relative overflow-hidden bg-zinc-950 text-white border-b border-white/10">
      <div
        className="absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(50% 220% at 20% 50%, #D9770677 0%, transparent 70%), radial-gradient(40% 220% at 85% 50%, #7C3AED66 0%, transparent 70%)',
        }}
      />
      <p className="relative max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm">
        <span className="font-bold tracking-tight">wrapcito 2026</span>
        <Link
          href="/wrap"
          className="group inline-flex items-center gap-1.5 text-white/90 underline underline-offset-4 decoration-white/40 hover:text-amber-200 hover:decoration-amber-200 transition-colors"
        >
          <span aria-hidden className="no-underline inline-block transition-transform duration-500 group-hover:rotate-12">🌯</span>
          Ver el wrap
        </Link>
      </p>
    </div>
  )
}
