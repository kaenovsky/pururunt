import type { Metadata } from 'next'
import type { WrapData } from '@/lib/wrap/types'
import wrap2026 from '@/lib/wrap/data/2026.json'
import WrapStories from './WrapStories'

// Frozen snapshot: regenerate with `npm run wrap:generate -- 2026`.
const data = wrap2026 as WrapData

const title = `foquito ${data.year} envuelto 🌯`
const description = `${data.totals.films} películas y ${data.totals.screenings.toLocaleString('es-AR')} funciones: el año en los cines chiquitos de Buenos Aires.`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/wrap' },
  openGraph: { title, description, url: 'https://foquito.ar/wrap' },
  twitter: { card: 'summary_large_image', title, description },
}

export default function WrapPage() {
  return <WrapStories data={data} />
}
