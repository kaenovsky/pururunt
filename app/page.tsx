import { getScreenings } from '@/lib/db'
import HomeClient from './components/HomeClient'
import Hero from './components/Hero';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import WrapBanner from './components/WrapBanner';
import { getSetting } from '@/lib/settings';
import type { Metadata } from 'next';
import { SITE_TITLE, SITE_DESCRIPTION, baseOpenGraph } from '@/lib/site';

export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { ...baseOpenGraph, title: SITE_TITLE, description: SITE_DESCRIPTION, url: '/', images: ['/og-image.png'] },
}

export default async function Home() {

  const [screenings, showWrapBanner] = await Promise.all([getScreenings(), getSetting('wrap_banner')]);

  return (
    <>
      {showWrapBanner && <WrapBanner />}
      <Navbar />
      <Hero />      
      <HomeClient initialScreenings={screenings} />
      <Footer />
    </>
  )
}