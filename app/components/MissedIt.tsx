import LetterboxdLink from './LetterboxdLink'
import { joinNames, screenedSpan } from '@/lib/screened'

interface MissedItProps {
  title: string
  tmdbId: number | null
  isEvent?: boolean
  isSeries?: boolean
  cinemas: string[]
  firstDate: string
  lastDate: string
}

/** For films no longer in the cartelera: where and when they screened, and a nudge to note them down. */
export default function MissedIt({ title, tmdbId, isEvent, isSeries, cinemas, firstDate, lastDate }: MissedItProps) {
  return (
    <div className="rounded-lg bg-sepia-light/60 border border-sepia-border p-5">
      <p className="text-xs font-bold uppercase tracking-widest text-neutral-500">¿Te la perdiste?</p>
      <p className="mt-2 text-neutral-800 leading-relaxed">
        Pasó por {joinNames(cinemas)} en {screenedSpan(firstDate, lastDate)}. Anotala para verla cuando puedas.
      </p>
      {!isEvent && !isSeries && (
        <div className="mt-4">
          <LetterboxdLink title={title} tmdbId={tmdbId} label="Anotala en tu watchlist de Letterboxd" />
        </div>
      )}
    </div>
  )
}
