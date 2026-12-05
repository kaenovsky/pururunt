import type { Screening } from './types'

export interface MovieDayGroup {
  key: string
  movieId: number
  date: string
  title: string
  poster: string | null
  overview: string | null
  rating: string | null
  duration: number | null
  vote_average: string | null
  director: string | null
  country: string | null
  showings: Screening[]
}

// Collapses the flat "one row per screening" list into one card per movie per day,
// carrying every cinema/showtime for that movie that day as `showings` — so the same
// movie playing twice at one cinema, or at several cinemas, becomes a single card
// instead of one duplicated card per screening.
export function groupScreeningsByMovieAndDay(screenings: Screening[]): MovieDayGroup[] {
  const map = new Map<string, MovieDayGroup>()

  for (const s of screenings) {
    const key = `${s.movie_id}|${s.date}`
    let group = map.get(key)
    if (!group) {
      group = {
        key,
        movieId: s.movie_id,
        date: s.date,
        title: s.title,
        poster: s.poster,
        overview: s.overview,
        rating: s.rating,
        duration: s.duration,
        vote_average: s.vote_average,
        director: s.director,
        country: s.country,
        showings: [],
      }
      map.set(key, group)
    }
    group.showings.push(s)
  }

  for (const group of map.values()) {
    group.showings.sort((a, b) => a.time.localeCompare(b.time))
  }

  return Array.from(map.values())
}
