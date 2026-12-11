import Link from 'next/link'
import Navbar from './components/Navbar'
import Footer from './components/Footer'

export default function NotFound() {
  return (
    <>
      <Navbar />
      <main className="max-w-2xl mx-auto px-4 py-24 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-neutral-400">404</p>
        <h1 className="mt-3 text-4xl md:text-5xl font-bold text-black">Esta función no existe</h1>
        <p className="mt-4 text-neutral-500">
          Puede que el link esté mal o que la película ya no esté en cartelera.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-700 transition-colors">
            Ver la cartelera
          </Link>
          <Link href="/films" className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-800 hover:border-black transition-colors">
            Buscar en el archivo
          </Link>
        </div>
      </main>
      <Footer />
    </>
  )
}
