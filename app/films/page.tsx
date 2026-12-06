import { getArchiveMonths, getArchivedMovies } from '@/lib/db'
import Navbar from '@/app/components/Navbar'
import Footer from '@/app/components/Footer'
import FilmsArchiveClient from './FilmsArchiveClient'
import type { Metadata } from 'next'
import { baseOpenGraph } from '@/lib/site'

export const revalidate = 3600

const title = 'Archivo · foquito.ar'
const description = 'Todas las películas que pasaron por los cines chiquitos de Buenos Aires, mes a mes.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/films' },
  openGraph: { ...baseOpenGraph, title, description, url: '/films', images: ['/og-image.png'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.png'] },
}

/** Most recent months that start open (and server-rendered). */
const OPEN_MONTHS = 2

export default async function FilmsPage() {
  const months = await getArchiveMonths()
  const openMonths = months.slice(0, OPEN_MONTHS).map((m) => m.month)
  const initialFilms = Object.fromEntries(
    await Promise.all(openMonths.map(async (month) => [month, await getArchivedMovies({ month })] as const)),
  )

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">
      <Navbar />

      <header className="max-w-7xl mx-auto px-4 pt-10">
        <h1 className="text-4xl md:text-5xl font-serif-display font-bold text-black">Archivo</h1>
        <p className="text-neutral-500 mt-2">Todas las películas que pasaron por foquito, mes a mes.</p>
      </header>

      <FilmsArchiveClient months={months} initialOpen={openMonths} initialFilms={initialFilms} />

      <Footer />
    </div>
  )
}
