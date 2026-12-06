// Text matching shared by every search box (client and server side).

/** Lowercase, without accents or extra spaces: "Crónica  de un NIÑO" → "cronica de un nino". */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** True when every word of the query appears in any of the fields (accent and case insensitive). */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = normalizeSearch(query).split(' ').filter(Boolean)
  if (!words.length) return true
  const haystack = normalizeSearch(fields.filter(Boolean).join(' '))
  return words.every((w) => haystack.includes(w))
}

/** Same letters Postgres `translate()` gets in the archive search, to strip accents without the unaccent extension. */
export const ACCENTED = 'áàäâéèëêíìïîóòöôúùüûñç'
export const UNACCENTED = 'aaaaeeeeiiiioooouuuunc'
