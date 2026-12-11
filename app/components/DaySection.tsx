import MovieDayCard from './MovieDayCard'
import type { MovieDayGroup } from '@/lib/group-screenings'
import type { FilmBadge } from '@/lib/film-badges'

interface DaySectionProps {
  formattedDate: string
  movieGroups: MovieDayGroup[]
  badgesFor: (movieId: number) => FilmBadge[]
}

export default function DaySection({ formattedDate, movieGroups, badgesFor }: DaySectionProps) {
  return (
    <section className="pt-6 pb-10">
      <h2 className="text-sm font-medium text-neutral-500 mb-5 first-letter:uppercase">{formattedDate}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-10">
        {movieGroups.map((group) => (
          <MovieDayCard key={group.key} group={group} badges={badgesFor(group.movieId)} />
        ))}
      </div>
    </section>
  )
}
