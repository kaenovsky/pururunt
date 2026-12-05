import { Star } from 'lucide-react'
import Link from 'next/link'
import ScreeningModalTrigger from './ScreeningModalTrigger'
import ShowtimesPopover from './ShowtimesPopover'
import type { MovieDayGroup } from '@/lib/group-screenings'
import type { Screening } from '@/lib/types'

// The card always reserves exactly one cinema line + one row of chips, so a movie with
// 12 showings is the same height as its neighbour with 1. Up to 3 chips fit in a row
// even on the 2-column mobile grid; past that, 2 chips + a "+N" that opens the full list.
const MAX_INLINE = 3

function groupByCinema(showings: Screening[]): [string, Screening[]][] {
  const map = new Map<string, Screening[]>()
  for (const s of showings) {
    if (!map.has(s.cinema)) map.set(s.cinema, [])
    map.get(s.cinema)!.push(s)
  }
  // showings arrive sorted by time, so cinemas end up ordered by their earliest showing
  return Array.from(map.entries())
}

function TimeChip({ screening }: { screening: Screening }) {
  return (
    <ScreeningModalTrigger screening={screening}>
      <button
        type="button"
        className="text-xs font-medium text-black bg-neutral-100 px-2 py-1 rounded cursor-pointer hover:bg-amber-100 hover:text-amber-800 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        title="Me interesa 💡"
      >
        {screening.time.slice(0, 5)}
      </button>
    </ScreeningModalTrigger>
  )
}

export default function MovieDayCard({ group }: { group: MovieDayGroup }) {
  const filmHref = `/film/${group.movieId}`
  const cinemas = groupByCinema(group.showings)
  const [firstCinema, firstShowings] = cinemas[0]
  const otherCinemas = cinemas.length - 1

  const fitsInline = otherCinemas === 0 && firstShowings.length <= MAX_INLINE
  const inline = fitsInline ? firstShowings : firstShowings.slice(0, MAX_INLINE - 1)
  const hiddenCount = group.showings.length - inline.length

  const meta = [group.director ?? group.country, group.duration && `${group.duration} min`]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="group flex flex-col h-full">

      {/* IMAGEN */}
      <div className="relative aspect-2/3 overflow-hidden rounded-sm bg-neutral-100">
        <Link href={filmHref} className="block relative aspect-2/3 overflow-hidden rounded-sm bg-neutral-100 cursor-pointer">
          {group.poster ? (
            <img
              src={group.poster}
              alt={group.title}
              className="w-full h-full object-cover group-hover:opacity-95 transition-opacity duration-300"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center border border-neutral-200">
              <span className="font-serif-display text-xl text-neutral-400 italic">{group.title}</span>
            </div>
          )}
        </Link>

        {group.vote_average && (
          <div className="absolute bottom-2 right-2 bg-black text-white px-2 py-1 rounded-full flex items-center gap-1 shadow-md">
            <Star size={8} className="text-yellow-400 fill-yellow-400" />
            <span className="text-[10px] font-bold">{Number(group.vote_average).toFixed(1)}</span>
          </div>
        )}
      </div>

      {/* INFO — `relative` anchors the showtimes popover to the card's width */}
      <div className="relative mt-3 flex flex-col gap-1">

        <div className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium truncate h-3.5 leading-none">
          {meta}
        </div>

        <Link href={filmHref}>
          <h3 className="text-sm font-bold leading-tight text-black line-clamp-1 hover:underline" title={group.title}>
            {group.title}
          </h3>
        </Link>

        <div className="text-[10px] font-bold text-blue-950 truncate">
          {firstCinema}
          {otherCinemas > 0 && (
            <span className="font-medium text-neutral-500"> · +{otherCinemas} {otherCinemas === 1 ? 'cine' : 'cines'}</span>
          )}
        </div>

        {/* Una sola fila, siempre: cada chip abre el modal 💡 de esa función */}
        <div className="flex flex-nowrap gap-1">
          {inline.map((s) => <TimeChip key={s.id} screening={s} />)}

          {hiddenCount > 0 && (
            <ShowtimesPopover label={`+${hiddenCount}`}>
              <div className="flex flex-col gap-3">
                {cinemas.map(([cinema, showings]) => (
                  <div key={cinema} className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-blue-950">{cinema}</span>
                    <div className="flex flex-wrap gap-1">
                      {showings.map((s) => <TimeChip key={s.id} screening={s} />)}
                    </div>
                  </div>
                ))}
              </div>
            </ShowtimesPopover>
          )}
        </div>

      </div>
    </div>
  )
}
