import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft } from 'lucide-react'
import Navbar from '@/app/components/Navbar'
import Footer from '@/app/components/Footer'
import Poster from '@/app/components/Poster'
import { getArchiveIndex } from '@/lib/db'
import { buildDirectors } from '@/lib/directors'
import { formatCountry } from '@/lib/country'
import { joinNames, screenedSpan } from '@/lib/screened'
import { baseOpenGraph } from '@/lib/site'

export const revalidate = 3600

// Rendered on first visit, then cached (ISR), like the film pages.
export async function generateStaticParams() {
  return []
}

async function getDirector(slug: string) {
  return buildDirectors(await getArchiveIndex()).find((d) => d.slug === slug) ?? null
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const director = await getDirector((await params).slug)
  if (!director) return {}
  const title = `${director.name} · foquito.ar`
  const n = director.films.length
  const description = `${n} ${n === 1 ? 'película' : 'películas'} de ${director.name} en los cines independientes de Buenos Aires.`
  const url = `/director/${director.slug}`
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { ...baseOpenGraph, title, description, url, images: director.films[0]?.poster ? [director.films[0].poster] : ['/og-image.png'] },
  }
}

export default async function DirectorPage({ params }: { params: Promise<{ slug: string }> }) {
  const director = await getDirector((await params).slug)
  if (!director) notFound()

  const showing = director.films.filter((f) => f.upcoming > 0)
  const past = director.films.filter((f) => f.upcoming === 0)
  const countries = [...new Set(director.films.flatMap((f) => (f.country ?? '').split(',').map((c) => c.trim()).filter(Boolean)))]
  const years = director.films.map((f) => f.year).filter((y): y is number => !!y).sort()

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 py-8 md:py-12">
        <Link href="/directores" className="inline-flex items-center gap-2 text-sm text-neutral-500 hover:text-black mb-8 transition-colors group">
          <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
          Directores
        </Link>

        <header className="mb-12">
          <p className="text-xs font-bold uppercase tracking-widest text-neutral-400">Dirección</p>
          <h1 className="mt-2 text-4xl md:text-6xl font-serif-display font-bold leading-tight text-black">{director.name}</h1>
          <p className="mt-4 text-neutral-500">
            {director.films.length} {director.films.length === 1 ? 'película' : 'películas'} en foquito
            {countries.length > 0 && <> · {countries.map((c) => formatCountry(c)).join(', ')}</>}
            {years.length > 1 && years[0] !== years[years.length - 1] && <> · {years[0]}–{years[years.length - 1]}</>}
          </p>
        </header>

        {showing.length > 0 && (
          <section className="mb-14">
            <h2 className="text-sm font-bold uppercase tracking-widest text-neutral-400 mb-6 border-b border-neutral-100 pb-2">En cartelera</h2>
            <FilmList films={showing} />
          </section>
        )}

        {past.length > 0 && (
          <section>
            <h2 className="text-sm font-bold uppercase tracking-widest text-neutral-400 mb-6 border-b border-neutral-100 pb-2">Pasaron por las salas</h2>
            <FilmList films={past} />
          </section>
        )}
      </main>
      <Footer />
    </div>
  )
}

function FilmList({ films }: { films: Awaited<ReturnType<typeof getArchiveIndex>> }) {
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-4 gap-y-8">
      {films.map((f) => (
        <li key={f.id}>
          <Link href={`/film/${f.id}`} className="group block">
            <div className="aspect-2/3 rounded-sm overflow-hidden bg-neutral-100 shadow-sm group-hover:shadow-lg transition-shadow">
              <Poster src={f.poster} alt={f.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
            </div>
            <p className="mt-2 text-sm font-bold leading-tight text-black group-hover:underline line-clamp-2">{f.title}</p>
            <p className="mt-0.5 text-xs text-neutral-500">
              {[f.year, f.upcoming > 0 ? `${f.upcoming} ${f.upcoming === 1 ? 'función' : 'funciones'}` : `${joinNames(f.cinemas)} · ${screenedSpan(f.firstScreeningDate, f.lastScreeningDate)}`].filter(Boolean).join(' · ')}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  )
}
