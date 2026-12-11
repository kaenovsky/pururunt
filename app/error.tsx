'use client' // Error boundaries must be Client Components

import { useEffect } from 'react'
import Link from 'next/link'
import Logo from './components/Logo'

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <>
      {/* The Navbar reads settings from the DB, so it can't render inside a client boundary. */}
      <nav className="border-b bg-zinc-950">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center">
          <Link href="/"><Logo className="text-3xl text-zinc-50" /></Link>
        </div>
      </nav>
      <main className="max-w-2xl mx-auto px-4 py-24 text-center">
        <h1 className="text-4xl md:text-5xl font-bold text-black">Se cortó la proyección</h1>
        <p className="mt-4 text-neutral-500">Algo falló de nuestro lado. Probá de nuevo en un momento.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => retry()}
            className="rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-700 transition-colors">
            Reintentar
          </button>
          <Link href="/" className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:border-black transition-colors">
            Ir a la cartelera
          </Link>
        </div>
      </main>
    </>
  )
}
