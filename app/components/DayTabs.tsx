interface DayTabsProps {
  dates: string[]
  selected: string
  onSelect: (date: string) => void
  today: string
  tomorrow: string
}

function label(date: string, today: string, tomorrow: string) {
  if (date === today) return 'Hoy'
  if (date === tomorrow) return 'Mañana'
  const wd = new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${Number(date.slice(8, 10))}`
}

/** One tab per day with screenings, scrollable on mobile. */
export default function DayTabs({ dates, selected, onSelect, today, tomorrow }: DayTabsProps) {
  if (dates.length === 0) return null
  return (
    <div role="tablist" aria-label="Día" className="max-w-7xl mx-auto px-4 pb-3 flex gap-1.5 overflow-x-auto no-scrollbar">
      {dates.map((d) => (
        <button
          key={d}
          type="button"
          role="tab"
          aria-selected={d === selected}
          onClick={() => onSelect(d)}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm font-medium tabular-nums transition-colors ${
            d === selected ? 'bg-black text-white' : 'text-neutral-500 hover:text-black hover:bg-neutral-100'
          }`}
        >
          {label(d, today, tomorrow)}
        </button>
      ))}
    </div>
  )
}
