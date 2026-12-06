import type { Metadata } from 'next'
import type { WrapData } from '@/lib/wrap/types'
import wrap2026 from '@/lib/wrap/data/2026.json'
import WrapStories from './WrapStories'
import { baseOpenGraph } from '@/lib/site'

// Frozen snapshot: regenerate with `npm run wrap:generate -- 2026`.
const data = wrap2026 as WrapData

const title = `wrapcito ${data.year} 💡`
const description = `${data.totals.films} películas y ${data.totals.screenings.toLocaleString('es-AR')} funciones: el año en los cines chiquitos de Buenos Aires.`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/wrap' },
  openGraph: { ...baseOpenGraph, title, description, url: '/wrap' },
  twitter: { card: 'summary_large_image', title, description },
}

export default function WrapPage() {
  return <WrapStories data={data} />
}
