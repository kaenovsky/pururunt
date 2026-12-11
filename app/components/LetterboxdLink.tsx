import { ExternalLink, Film } from 'lucide-react'
import { getLetterboxdUrl } from '@/lib/calendar-url'

/** "Ver ficha en Letterboxd": the TMDB-linked page, or a title search without TMDB. Hidden for events and series (Letterboxd is films only). */
export default function LetterboxdLink({ title, tmdbId, isEvent, isSeries, label = 'Ver ficha en Letterboxd' }: {
  title: string; tmdbId?: number | null; isEvent?: boolean; isSeries?: boolean; label?: string
}) {
  if (isEvent || isSeries) return null
  const href = getLetterboxdUrl(title, tmdbId)
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="btn-action-minimal">
      <Film size={20} className="text-neutral-600" />
      <span>{label}</span>
      <ExternalLink size={14} className="ml-auto text-neutral-400" />
    </a>
  )
}
