import { getArchiveMonths, getArchivedMovies } from '@/lib/db'
import Navbar from '@/app/components/Navbar'
import Footer from '@/app/components/Footer'
import FilmsArchiveClient from './FilmsArchiveClient'

export const revalidate = 3600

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
