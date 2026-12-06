'use client'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import Poster from './Poster'

export interface SearchOption {
  id: string | number
  title: string
  /** Second line: director, year… */
  subtitle?: string | null
  poster?: string | null
}

interface FilmSearchProps {
  value: string
  onChange: (query: string) => void
  /**
   * When given, the box works as a combobox: these show as a dropdown under the input,
   * navigable with the arrow keys. Leave it out when the page shows the results itself.
   */
  suggestions?: SearchOption[]
  onSelect?: (option: SearchOption) => void
  loading?: boolean
  placeholder?: string
  /** Accessible name of the box */
  label?: string
  className?: string
}

// Search box shared by the /films archive and (next) the home cartelera. It only owns
// the text and the keyboard: where the results come from is up to the page.
export default function FilmSearch({
  value,
  onChange,
  suggestions,
  onSelect,
  loading = false,
  placeholder = 'Buscar por película o director',
  label = 'Buscar películas',
  className = '',
}: FilmSearchProps) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(-1)

  const showList = !!suggestions && focused && value.trim().length > 0 && suggestions.length > 0

  function select(option: SearchOption) {
    onSelect?.(option)
    setActive(-1)
    inputRef.current?.blur()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      if (showList && active >= 0) setActive(-1)
      else onChange('')
      return
    }
    if (!showList) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      select(suggestions[active])
    }
  }

  return (
    <div className={`relative ${className}`}>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setActive(-1)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        // Delay so a click on a suggestion lands before the list closes.
        onBlur={() => setTimeout(() => setFocused(false), 120)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        {...(suggestions && {
          role: 'combobox',
          'aria-expanded': showList,
          'aria-controls': listId,
          'aria-autocomplete': 'list' as const,
          'aria-activedescendant': active >= 0 ? `${listId}-${active}` : undefined,
        })}
        className="w-full bg-transparent border border-neutral-200 hover:border-neutral-400 focus:border-black text-neutral-900 text-sm rounded-full py-2.5 pl-10 pr-10 focus:outline-none transition-colors placeholder:text-neutral-400 [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
        {loading ? (
          <Loader2 size={16} className="animate-spin text-neutral-400" aria-label="Buscando" />
        ) : value ? (
          <button
            type="button"
            onClick={() => {
              onChange('')
              inputRef.current?.focus()
            }}
            aria-label="Borrar búsqueda"
            className="p-0.5 rounded-full text-neutral-400 hover:text-black hover:bg-neutral-100 transition-colors"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-2 bg-white border border-neutral-200 rounded-xl shadow-xl overflow-hidden max-h-96 overflow-y-auto"
        >
          {suggestions.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(o)}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${i === active ? 'bg-neutral-100' : ''}`}
            >
              <div className="w-8 aspect-2/3 shrink-0 rounded-sm overflow-hidden bg-neutral-100">
                {o.poster && <Poster src={o.poster} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-neutral-900 truncate">{o.title}</p>
                {o.subtitle && <p className="text-xs text-neutral-500 truncate">{o.subtitle}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
