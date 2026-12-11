import { getScreenings, getFilmFacts } from '@/lib/db'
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
  const facts = await getFilmFacts([...new Set(screenings.map((s) => s.movie_id))]);

  return (
    <>
      <Navbar />
      <HomeClient initialScreenings={screenings} facts={facts} />
      <Footer />
    </>
  )
}
