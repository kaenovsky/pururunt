'use client'

import { useState, useMemo, useEffect } from 'react'
import FilterBar from './FilterBar'
import DaySection from './DaySection'
import type { Screening } from '@/lib/types'
import { isScreeningPast, argentinaTodayStr } from '@/lib/screening-time'
import { groupScreeningsByMovieAndDay, type MovieDayGroup } from '@/lib/group-screenings'

interface HomeClientProps {
  initialScreenings: Screening[];
}

interface GroupedMovies {
  [date: string]: MovieDayGroup[];
}

export default function HomeClient({ initialScreenings }: HomeClientProps) {

  const [screenings] = useState<Screening[]>(initialScreenings)

  const [selectedCinema, setSelectedCinema] = useState<string>('all')
  const [selectedMovie, setSelectedMovie] = useState<string>('all')

  // Screenings from today that already started (+1hr grace) shouldn't clutter the
  // cartelera. The clock is read after mount so the first client render matches the
  // server HTML (ISR-cached, possibly an hour old) and hydration doesn't mismatch.
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => setNow(Date.now()), [])

  const upcomingScreenings = useMemo(
    () => now === null ? screenings : screenings.filter(s => !isScreeningPast(s.date, s.time, now)),
    [screenings, now]
  )

  const uniqueCinemas = useMemo(() =>
    [...new Set(upcomingScreenings.map(s => s.cinema))].sort(),
  [upcomingScreenings])

  const uniqueMovies = useMemo(() =>
    [...new Set(upcomingScreenings.map(s => s.title))].sort(),
  [upcomingScreenings])

  const filteredScreenings = useMemo(() => {
    return upcomingScreenings.filter(s => {
      const matchCinema = selectedCinema === 'all' || s.cinema === selectedCinema
      const matchMovie = selectedMovie === 'all' || s.title === selectedMovie
      return matchCinema && matchMovie
    })
  }, [upcomingScreenings, selectedCinema, selectedMovie])

  const groupedScreenings: GroupedMovies = useMemo(() => {
    const byDate: Record<string, Screening[]> = {}
    for (const item of filteredScreenings) {
      if (!byDate[item.date]) byDate[item.date] = []
      byDate[item.date].push(item)
    }

    const byDateAndMovie: GroupedMovies = {}
    for (const date of Object.keys(byDate)) {
      byDateAndMovie[date] = groupScreeningsByMovieAndDay(byDate[date])
    }
    return byDateAndMovie
  }, [filteredScreenings])

  const formatDate = (dateString: string) => {
    const date = new Date(`${dateString}T12:00:00`)
    return date.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  }

  const todayStr = argentinaTodayStr();

  return (
    <div className="min-h-screen bg-white text-neutral-900 font-sans">    
      
      {selectedCinema === 'all' && selectedMovie === 'all'}
      
      <FilterBar 
        cinemas={uniqueCinemas} 
        movies={uniqueMovies} 
        selectedCinema={selectedCinema} 
        selectedMovie={selectedMovie}
        onCinemaChange={setSelectedCinema}
        onMovieChange={setSelectedMovie}
      />

      <main className="max-w-7xl mx-auto px-4 mt-8 pb-20">
        {Object.keys(groupedScreenings).length === 0 ? (
          <div className="text-center py-20 border border-dashed border-neutral-200 rounded-lg">
            <p className="text-neutral-400">No hay funciones disponibles.</p>
          </div>
        ) : (
          Object.keys(groupedScreenings).sort().map((date) => (
            <DaySection
              key={date}
              date={date}
              formattedDate={formatDate(date)}
              movieGroups={groupedScreenings[date]}
              isToday={date === todayStr}
            />
          ))
        )}
      </main>
    </div>
  )
}