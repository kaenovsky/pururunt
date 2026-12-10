'use client'
import { useActionState, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import type { Cinema, Room } from '@/lib/types'
import { getRoomsForCinemaAction, createScreeningsAction, type CreateScreeningsState } from '../actions'
import { WEEKDAYS, expandRange, isDateStr, isTimeStr, shortDate, MAX_RANGE_DAYS } from '@/lib/screening-dates'

interface Props {
  cinemas: Cinema[]
  movies: { id: number; title: string }[]
  initialMovieId?: number
}

type Mode = 'range' | 'days'

export default function NewScreeningsForm({ cinemas, movies, initialMovieId }: Props) {
  const [state, formAction, submitting] = useActionState<CreateScreeningsState, FormData>(createScreeningsAction, null)

  // Film: titles are unique in the DB, so the datalist's text maps back to an id.
  const [filmText, setFilmText] = useState(movies.find((m) => m.id === initialMovieId)?.title ?? '')
  const movie = movies.find((m) => m.title === filmText.trim())

  const [cinemaId, setCinemaId] = useState<number | ''>('')
  const [rooms, setRooms] = useState<Room[]>([])
  const [roomId, setRoomId] = useState<number | ''>('')
  const [loadingRooms, startRooms] = useTransition()

  const [mode, setMode] = useState<Mode>('range')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [weekdays, setWeekdays] = useState<number[]>(WEEKDAYS.map((w) => w.day))
  const [days, setDays] = useState<string[]>([])
  const [dayInput, setDayInput] = useState('')

  const [times, setTimes] = useState<string[]>([])
  const [timeInput, setTimeInput] = useState('')

  function changeCinema(id: number) {
    setCinemaId(id || '')
    setRooms([])
    setRoomId('')
    if (!id) return
    startRooms(async () => {
      const fetched = await getRoomsForCinemaAction(id)
      setRooms(fetched)
      if (fetched.length > 0) setRoomId(fetched[0].id)
    })
  }

  const dates = useMemo(
    () => (mode === 'range' ? expandRange(from, to || from, weekdays) : [...days].sort()),
    [mode, from, to, weekdays, days],
  )
  const tooLong = mode === 'range' && isDateStr(from) && isDateStr(to) &&
    (Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_RANGE_DAYS

  function addDay() {
    if (isDateStr(dayInput) && !days.includes(dayInput)) setDays([...days, dayInput])
    setDayInput('')
  }
  function addTime() {
    const t = timeInput.slice(0, 5)
    if (isTimeStr(t) && !times.includes(t)) setTimes([...times, t].sort())
    setTimeInput('')
  }
  const toggleWeekday = (d: number) =>
    setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]))

  const total = dates.length * times.length
  const ready = !!movie && !!roomId && total > 0 && total <= 300

  return (
    <form action={formAction} className="space-y-6 max-w-2xl">
      {/* What the server receives */}
      <input type="hidden" name="movieId" value={movie?.id ?? ''} />
      {dates.map((d) => <input key={d} type="hidden" name="date" value={d} />)}
      {times.map((t) => <input key={t} type="hidden" name="time" value={t} />)}

      <div>
        <label className="form-label" htmlFor="film">Película *</label>
        <input id="film" list="film-options" value={filmText} onChange={(e) => setFilmText(e.target.value)}
          placeholder="Escribí para buscar…" autoComplete="off" className="form-input" />
        <datalist id="film-options">
          {movies.map((m) => <option key={m.id} value={m.title} />)}
        </datalist>
        {filmText.trim() && !movie && (
          <p className="mt-1 text-xs text-amber-700">
            Elegí una de la lista. Si no está, <Link href="/admin/films/new" className="underline">creala primero</Link>.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="form-label" htmlFor="cinema">Cine *</label>
          <select id="cinema" value={cinemaId} onChange={(e) => changeCinema(Number(e.target.value))} className="form-input">
            <option value="">Elegí un cine…</option>
            {cinemas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="roomId">
            Sala * {loadingRooms && <span className="text-neutral-400 font-normal">(cargando…)</span>}
          </label>
          <select id="roomId" name="roomId" value={roomId} onChange={(e) => setRoomId(Number(e.target.value) || '')}
            disabled={rooms.length === 0} className="form-input disabled:opacity-40">
            <option value="">{rooms.length === 0 ? 'Elegí un cine primero' : 'Elegí una sala…'}</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>Sala {r.number ?? `#${r.id}`}</option>)}
          </select>
        </div>
      </div>

      {/* Dates */}
      <fieldset className="space-y-3">
        <legend className="form-label">Fechas *</legend>
        <div className="inline-flex rounded-md border border-neutral-300 overflow-hidden text-sm">
          {([['range', 'Rango'], ['days', 'Días sueltos']] as const).map(([m, label]) => (
            <button key={m} type="button" onClick={() => setMode(m)}
              className={`px-3 py-1.5 ${mode === m ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-700 hover:bg-neutral-100'}`}>
              {label}
            </button>
          ))}
        </div>

        {mode === 'range' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs text-neutral-500 mb-1" htmlFor="from">Desde</label>
                <input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="form-input" />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 mb-1" htmlFor="to">Hasta</label>
                <input id="to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="form-input" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKDAYS.map((w) => (
                <button key={w.day} type="button" onClick={() => toggleWeekday(w.day)} aria-pressed={weekdays.includes(w.day)}
                  className={`w-11 py-1 rounded-md text-xs font-semibold border ${weekdays.includes(w.day)
                    ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-400 border-neutral-300 hover:text-neutral-700'}`}>
                  {w.short}
                </button>
              ))}
              <button type="button" onClick={() => setWeekdays(weekdays.length === 7 ? [] : WEEKDAYS.map((w) => w.day))}
                className="ml-1 text-xs text-neutral-500 hover:text-neutral-900 underline">
                {weekdays.length === 7 ? 'ninguno' : 'todos'}
              </button>
            </div>
            <p className="text-xs text-neutral-500">Sin &quot;hasta&quot;, es un solo día. Desmarcá los días de la semana sin función.</p>
            {tooLong && <p className="text-xs text-amber-700">El rango se corta a los {MAX_RANGE_DAYS} días.</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input type="date" value={dayInput} onChange={(e) => setDayInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDay() } }} className="form-input w-44!" />
              <button type="button" onClick={addDay} disabled={!isDateStr(dayInput)}
                className="text-sm font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 px-3 py-2 rounded-md disabled:opacity-40">
                Agregar día
              </button>
            </div>
            <Chips items={[...days].sort()} label={shortDate} onRemove={(d) => setDays(days.filter((x) => x !== d))} />
          </div>
        )}
      </fieldset>

      {/* Times */}
      <fieldset className="space-y-2">
        <legend className="form-label">Horarios *</legend>
        <div className="flex items-center gap-2">
          <input type="time" value={timeInput} onChange={(e) => setTimeInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTime() } }} className="form-input w-36!" />
          <button type="button" onClick={addTime} disabled={!isTimeStr(timeInput.slice(0, 5))}
            className="text-sm font-medium text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-100 px-3 py-2 rounded-md disabled:opacity-40">
            Agregar horario
          </button>
        </div>
        <Chips items={times} label={(t) => t} onRemove={(t) => setTimes(times.filter((x) => x !== t))} />
        <p className="text-xs text-neutral-500">Cada horario se repite en todas las fechas.</p>
      </fieldset>

      <div className="w-56">
        <label className="form-label" htmlFor="format">Formato</label>
        <input id="format" name="format" placeholder="2D, 4K, 35mm…" className="form-input" />
      </div>

      {/* Preview */}
      {total > 0 && (
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm">
          <p className="font-medium text-neutral-900 mb-1.5">
            {total} función{total > 1 ? 'es' : ''}{total > 300 && <span className="text-red-600 font-normal"> — máximo 300 de una vez</span>}
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 text-xs text-neutral-600 tabular-nums">
            {dates.map((d) => <li key={d}><span className="text-neutral-900">{shortDate(d)}</span> · {times.join(', ')}</li>)}
          </ul>
        </div>
      )}

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.result && <Result result={state.result} movieId={movie?.id} />}

      <div className="flex items-center gap-3 pt-2">
        <button type="submit" disabled={!ready || submitting}
          className="bg-neutral-900 text-white px-5 py-2 rounded-md text-sm font-medium hover:bg-neutral-700 transition-colors disabled:opacity-40">
          {submitting ? 'Creando…' : total > 1 ? `Crear ${total} funciones` : 'Crear función'}
        </button>
        <Link href="/admin/screenings" className="text-sm text-neutral-500 hover:text-neutral-900 transition-colors">
          Volver
        </Link>
      </div>
    </form>
  )
}

function Chips({ items, label, onRemove }: { items: string[]; label: (v: string) => string; onRemove: (v: string) => void }) {
  if (items.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((v) => (
        <li key={v} className="inline-flex items-center gap-1 rounded-full bg-neutral-900 text-white text-xs pl-2.5 pr-1 py-0.5 tabular-nums">
          {label(v)}
          <button type="button" onClick={() => onRemove(v)} aria-label={`Quitar ${label(v)}`} className="rounded-full hover:bg-neutral-700 p-0.5">
            <X size={12} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Result({ result, movieId }: { result: NonNullable<NonNullable<CreateScreeningsState>['result']>; movieId?: number }) {
  return (
    <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm space-y-1.5">
      <p className="font-medium text-green-900">
        {result.created.length} función{result.created.length === 1 ? '' : 'es'} creada{result.created.length === 1 ? '' : 's'}.
        {movieId && <> <Link href={`/admin/screenings?film=${movieId}&when=all`} className="underline font-normal">Ver las funciones de la película</Link></>}
      </p>
      {result.existing.length > 0 && (
        <p className="text-xs text-neutral-600">
          Ya existían: {result.existing.map((c) => `${shortDate(c.date)} ${c.time}`).join(', ')}
        </p>
      )}
    </div>
  )
}
