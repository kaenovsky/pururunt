import { BADGE_LABEL, type FilmBadge } from '@/lib/film-badges'

const STYLE: Record<FilmBadge, string> = {
  featured: 'bg-accent text-white',
  new: 'bg-amber-300 text-black',
  single: 'bg-white text-black',
  classic: 'bg-black/80 text-white',
}

/** Small labels stacked over a poster's top-left corner. */
export default function FilmBadges({ badges, max = 2 }: { badges: FilmBadge[]; max?: number }) {
  if (badges.length === 0) return null
  return (
    <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
      {badges.slice(0, max).map((b) => (
        <span key={b} className={`px-1.5 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider shadow-sm ${STYLE[b]}`}>
          {BADGE_LABEL[b]}
        </span>
      ))}
    </div>
  )
}
