// Shared (client + server) helpers for comparing people's names.

/** True when the text is written in Latin script (accents allowed). */
export const isLatin = (s: string) => /^[\p{Script=Latin}\p{M}\s.,'’\-()]+$/u.test(s)

export const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const tokens = (name: string) => strip(name).replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/).filter(Boolean)
const splitNames = (s: string) => s.split(',').map((n) => n.trim()).filter(Boolean)

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

/**
 * Same person written differently? Handles "Ming-liang"/"Mingliang", "Dave"/"David",
 * typos ("Marino"/"Mariano"), middle names and transliterations ("Roustaee"/"Roustaei").
 * Deliberately NOT fooled by a shared first name ("Luis Ortega" vs "Luis Buñuel").
 */
export function samePerson(a: string, b: string) {
  const ta = tokens(a)
  const tb = tokens(b)
  if (!ta.length || !tb.length) return false
  const ka = ta.join('')
  const kb = tb.join('')
  if (ka === kb || (ka.length >= 8 && levenshtein(ka, kb) <= 2)) return true
  const la = ta[ta.length - 1]
  const lb = tb[tb.length - 1]
  // Same surname + same initial ("Dave"/"David"); not siblings ("Luc"/"Jean-Pierre Dardenne").
  const sameInitial = ta.length === 1 || tb.length === 1 || ta[0][0] === tb[0][0]
  if (sameInitial && la.length >= 3 && la === lb) return true
  if (sameInitial && la.length >= 5 && levenshtein(la, lb) <= 1) return true
  // Surname-first names (Chinese/Korean): compare the first token + the rest joined.
  return ta[0] === tb[0] && ta[0].length >= 2 && levenshtein(ta.slice(1).join(''), tb.slice(1).join('')) <= 2 && ta.length > 1 && tb.length > 1
}

export type DirectorCheck = 'match' | 'mismatch' | 'unknown'

export function compareDirectors(db: string | null, tmdb: string | null): DirectorCheck {
  if (!db?.trim() || !tmdb?.trim()) return 'unknown'
  const dbNames = splitNames(db)
  const tmdbNames = splitNames(tmdb)
  if (dbNames.some((d) => tmdbNames.some((t) => samePerson(d, t)))) return 'match'
  // Can't compare names we can't read.
  if (dbNames.some((n) => !isLatin(n)) || tmdbNames.some((n) => !isLatin(n))) return 'unknown'
  return 'mismatch'
}

