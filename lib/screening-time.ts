// Argentina is UTC-3 with no DST, so a fixed offset is enough — no timezone
// library needed. Same pattern as the ical route's calendar event generation.
export function screeningDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time.slice(0, 5)}:00-03:00`)
}

export function isScreeningPast(date: string, time: string, now = Date.now(), graceMinutes = 60): boolean {
  return screeningDateTime(date, time).getTime() + graceMinutes * 60_000 < now
}

// "Today" in Argentina's calendar, not the server/browser's local timezone — matters
// between ~21:00 and midnight ART, when UTC has already rolled over to the next day.
export function argentinaTodayStr(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
}
