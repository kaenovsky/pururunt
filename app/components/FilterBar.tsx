import type { ReactNode } from 'react'
import { Filter } from 'lucide-react'
import FilmSearch, { type SearchOption } from './FilmSearch'

interface FilterBarProps {
  cinemas: string[]
  selectedCinema: string
  onCinemaChange: (cinema: string) => void
  query: string
  onQueryChange: (query: string) => void
  suggestions: SearchOption[]
  onSuggestionSelect: (option: SearchOption) => void
  /** Second row inside the sticky bar (the day tabs) */
  children?: ReactNode
}

export default function FilterBar({ cinemas, selectedCinema, onCinemaChange, query, onQueryChange, suggestions, onSuggestionSelect, children }: FilterBarProps) {
  return (
    <div className="sticky top-16 z-40 bg-white/95 backdrop-blur-sm border-b border-neutral-100 transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 py-3 flex gap-2 sm:gap-3">
        <div className="relative w-32 sm:w-56 shrink-0">
          <select
            value={selectedCinema}
            onChange={(e) => onCinemaChange(e.target.value)}
            aria-label="Cine"
            className="w-full appearance-none bg-transparent border border-neutral-200 hover:border-neutral-400 text-neutral-900 text-xs sm:text-sm rounded-full py-2.5 pl-3 pr-8 focus:outline-none transition-colors cursor-pointer truncate"
          >
            <option value="all">Todos los cines</option>
            {cinemas.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <Filter className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={12} />
        </div>

        <FilmSearch
          value={query}
          onChange={onQueryChange}
          suggestions={suggestions}
          onSelect={onSuggestionSelect}
          placeholder="Buscar película o director"
          label="Buscar en la cartelera"
          className="flex-1 min-w-0"
        />
      </div>
      {children}
    </div>
  )
}
