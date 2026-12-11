import { getScreenings, getFilmFacts, getArchiveIndex } from '@/lib/db'
import type { ArchiveTeaserData } from './components/ArchiveTeaser'
import HomeClient from './components/HomeClient'
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import type { Metadata } from 'next';
import { SITE_TITLE, SITE_DESCRIPTION, baseOpenGraph } from '@/lib/site';

export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { ...baseOpenGraph, title: SITE_TITLE, description: SITE_DESCRIPTION, url: '/', images: ['/og-image.png'] },
}

export default async function Home() {
  const screenings = await getScreenings();
  const [facts, archive] = await Promise.all([
    getFilmFacts([...new Set(screenings.map((s) => s.movie_id))]),
    getArchiveIndex(),
  ]);
  const teaser: ArchiveTeaserData = {
    total: archive.length,
    since: archive.reduce<string | null>((min, f) => (!min || f.firstScreeningDate < min ? f.firstScreeningDate : min), null),
    recent: archive
      .filter((f) => f.upcoming === 0)
      .sort((a, b) => b.lastScreeningDate.localeCompare(a.lastScreeningDate))
      .slice(0, 10)
      .map((f) => ({ id: f.id, title: f.title, poster: f.poster })),
  };

  return (
    <>
      <Navbar />
      <HomeClient initialScreenings={screenings} facts={facts} archive={teaser} />
      <Footer />
    </>
  )
}
