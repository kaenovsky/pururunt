// How a past film is described ("Pasó por Lorca y Cosmos en nov 2025"). Shared (client + server).

/** "nov 2025" (or "noviembre de 2025" with long). */
export function monthYear(date: string, long = false): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', { month: long ? 'long' : 'short', year: 'numeric' }).replace('.', '')
}

/** "Lorca", "Lorca y Cosmos", "Lorca, Cosmos y Cacodelphia" */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** "nov 2025" or "nov – dic 2025" / "dic 2025 – ene 2026" for the span between two dates. */
export function screenedSpan(first: string, last: string): string {
  const a = monthYear(first)
  const b = monthYear(last)
  if (a === b) return a
  return first.slice(0, 4) === last.slice(0, 4) ? `${a.split(' ')[0]} – ${b}` : `${a} – ${b}`
}
