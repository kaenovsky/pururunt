// Date helpers for loading many screenings at once (admin "Agregar funciones").
// Shared by the form's preview and the server action. Dates are YYYY-MM-DD strings
// handled in UTC so the browser's timezone never shifts a day.

/** Monday first, as the newsletters write them. Values are Date#getUTCDay(). */
export const WEEKDAYS = [
  { day: 1, short: 'Lun' }, { day: 2, short: 'Mar' }, { day: 3, short: 'Mié' }, { day: 4, short: 'Jue' },
  { day: 5, short: 'Vie' }, { day: 6, short: 'Sáb' }, { day: 0, short: 'Dom' },
] as const

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const isDateStr = (s: string) => DATE_RE.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`))
export const isTimeStr = (s: string) => TIME_RE.test(s)

/** Most days a range may expand to, so a typo in the year can't create thousands of rows. */
export const MAX_RANGE_DAYS = 120

/** Every date from `from` to `to` (inclusive) that falls on one of `weekdays`. */
export function expandRange(from: string, to: string, weekdays: readonly number[]): string[] {
  if (!isDateStr(from) || !isDateStr(to) || from > to) return []
  const out: string[] = []
  const d = new Date(`${from}T00:00:00Z`)
  for (let i = 0; i < MAX_RANGE_DAYS && d.toISOString().slice(0, 10) <= to; i++) {
    if (weekdays.includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/** "Vie 11/12" */
export function shortDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  const wd = WEEKDAYS.find((w) => w.day === d.getUTCDay())!.short
  return `${wd} ${date.slice(8, 10)}/${date.slice(5, 7)}`
}
