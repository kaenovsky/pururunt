import { getScreenings } from '@/lib/db'
import HomeClient from './components/HomeClient'
import Hero from './components/Hero';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import WrapBanner from './components/WrapBanner';

export const revalidate = 3600; 

export default async function Home() {

  const screenings = await getScreenings();

  return (
    <>
      <Navbar />
      <WrapBanner />
      <Hero />      
      <HomeClient initialScreenings={screenings} />
      <Footer />
    </>
  )
}