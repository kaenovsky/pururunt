import type { Metadata } from 'next'
import Navbar from '@/app/components/Navbar'
import Footer from '@/app/components/Footer'
import { getArchiveIndex } from '@/lib/db'
import { buildDirectors } from '@/lib/directors'
import { baseOpenGraph } from '@/lib/site'
import DirectorsClient, { type DirectorSummary } from './DirectorsClient'

export const revalidate = 3600

const title = 'Directores · foquito.ar'
const description = 'Las directoras y directores cuyas películas pasaron por los cines independientes de Buenos Aires.'

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: '/directores' },
  openGraph: { ...baseOpenGraph, title, description, url: '/directores', images: ['/og-image.png'] },
}

export default async function DirectorsPage() {
  const directors: DirectorSummary[] = buildDirectors(await getArchiveIndex()).map((d) => ({
    name: d.name,
    slug: d.slug,
    count: d.films.length,
    showing: d.showing,
    posters: d.films.slice(0, 3).map((f) => ({ title: f.title, poster: f.poster })),
    years: [...new Set(d.films.map((f) => f.year).filter((y): y is number => !!y))].sort(),
    titles: d.films.flatMap((f) => [f.title, f.original_title ?? '']).join(' '),
  }))

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">
      <Navbar />
      <header className="max-w-7xl mx-auto px-4 pt-10">
        <h1 className="text-4xl md:text-5xl font-serif-display font-bold text-black">Directores</h1>
        <p className="text-neutral-500 mt-2 max-w-2xl">
          {directors.length} directoras y directores cuyas películas pasaron por las salas. Los que vuelven, primero.
        </p>
      </header>
      <DirectorsClient directors={directors} />
      <Footer />
    </div>
  )
}
