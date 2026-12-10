import 'server-only'
import type { ScrapedMovie } from './types'

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ', '&eacute;': 'é', '&iacute;': 'í', '&oacute;': 'ó', '&uacute;': 'ú',
  '&ntilde;': 'ñ', '&aacute;': 'á', '&Aacute;': 'Á', '&Eacute;': 'É', '&Iacute;': 'Í',
  '&Oacute;': 'Ó', '&Uacute;': 'Ú', '&Ntilde;': 'Ñ', '&ndash;': '-', '&mdash;': '—',
  '&quot;': '"', '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"',
  '&hellip;': '…', '&laquo;': '«', '&raquo;': '»', '&Acirc;': 'Â', '&acirc;': 'â', '&circ;': 'ˆ',
}

function stripTags(str: string | null | undefined): string {
  if (!str) return ''
  let text = str.replace(/<br\s*\/?>/gi, ' ')
  text = text.replace(/<[^>]+>/g, ' ')
  for (const [entity, char] of Object.entries(HTML_ENTITIES)) {
    text = text.replace(new RegExp(entity, 'gi'), char)
  }
  // Numeric HTML entities (some mail clients emit &#243; / &#xF3; instead of named entities).
  text = text.replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
  text = text.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  return text.replace(/\s+/g, ' ').trim()
}

const MONTHS_MAP: Record<string, number> = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
  julio: 6, agosto: 7, septiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
}

interface CycleRange {
  startDay: number
  startMonth: number
  endDay: number
  endMonth: number
}

// Accepts both "del D de MES al D de MES" (cycles crossing a month boundary, e.g. the
// weekly newsletter's own subject format "del 30 de Julio al 5 de Agosto") and the
// simpler "del D al D de MES" for cycles within a single month.
function parsePeriod(periodText: string): CycleRange | null {
  const dual = periodText.match(
    /del\s+(\d+)\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s+al\s+(\d+)\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)/i
  )
  if (dual) {
    const startMonth = MONTHS_MAP[dual[2].toLowerCase()]
    const endMonth = MONTHS_MAP[dual[4].toLowerCase()]
    if (startMonth != null && endMonth != null) {
      return { startDay: parseInt(dual[1], 10), startMonth, endDay: parseInt(dual[3], 10), endMonth }
    }
  }
  const single = periodText.match(/del\s+(\d+)\s+al\s+(\d+)\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)/i)
  if (single) {
    const month = MONTHS_MAP[single[3].toLowerCase()]
    if (month != null) {
      return { startDay: parseInt(single[1], 10), startMonth: month, endDay: parseInt(single[2], 10), endMonth: month }
    }
  }
  return null
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

interface ResolvedDay {
  day: number
  month: number
  yearOffset: number
}

// Decides which side of the cycle (start month or end month) a bare day number belongs
// to when the newsletter's period crosses a month boundary, e.g. day 2 in "del 30 de
// Julio al 5 de Agosto" is unambiguously August, not July.
function resolveDay(day: number, range: CycleRange | null): ResolvedDay | null {
  if (!range || range.startMonth === range.endMonth) {
    return { day, month: range ? range.startMonth : new Date().getMonth(), yearOffset: 0 }
  }
  if (day >= range.startDay) return { day, month: range.startMonth, yearOffset: 0 }
  if (day <= range.endDay) return { day, month: range.endMonth, yearOffset: range.endMonth < range.startMonth ? 1 : 0 }
  return null
}

interface FlatScreening {
  movieTitle: string
  rating: string
  synopsis: string
  poster: string
  date: string
  time: string
}

// Each schedule line (e.g. "Jue 30 - Dom 2 - Mar 4, 21:00hs") lives in its own <p>,
// one time value per <p>. Splitting on the real <p> boundaries — instead of trying to
// re-detect day names in already-flattened text — means a line listing several days
// under one trailing time no longer loses every day but the last.
function extractScheduleEntries(rawFragment: string): string[] {
  const paragraphs = [...rawFragment.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
  if (paragraphs.length > 0) {
    return paragraphs.map((m) => stripTags(m[1])).filter((s) => s.length > 0)
  }
  // No paragraph tags found (e.g. plain-text input) — fall back to one entry per line.
  return rawFragment.split(/\r?\n/).map((s) => stripTags(s)).filter((s) => s.length > 0)
}

// Ported from the n8n "getNewsletterDataCaco" code node. `periodText` replaces the
// original Gmail subject line (e.g. "del 30 de Julio al 5 de Agosto"), which the
// admin now pastes manually alongside the newsletter body.
export function parseCacodelphiaNewsletter(html: string, periodText: string): ScrapedMovie[] {
  const baseYear = new Date().getFullYear()
  const range = parsePeriod(periodText)

  const flat: FlatScreening[] = []
  const blocks = html.split(/Comprar Entradas/i)

  for (const block of blocks) {
    if (!block.includes('Horarios:')) continue

    const imgMatch = block.match(/src="([^"]+)"/i)
    const posterUrl = imgMatch ? imgMatch[1] : ''

    // Title comes straight from the <h3> tag — structural extraction instead of picking
    // the "last surviving line" of untagged text, which used to merge in the adjacent
    // "<p><strong>C:</strong> RATING</p>" line whenever no other <p>/<br> separated them.
    const titleMatch = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)
    const title = titleMatch ? stripTags(titleMatch[1]) : ''
    if (!title) continue

    const cleanBlock = stripTags(block)
    const rating = (cleanBlock.match(/C:\s*([^\s]+)/i) || [])[1] || 'ATP'
    const synopsis = (cleanBlock.match(/Sinopsis:\s*(.*?)(?:$)/i) || [])[1] || ''

    // Match on the still-tagged block (not cleanBlock) so <p> boundaries survive.
    const horarioRawMatch = block.match(/Horarios:[\s\S]*?(?=Sinopsis:)/i)
    if (!horarioRawMatch) continue

    const scheduleEntries = extractScheduleEntries(horarioRawMatch[0])

    for (const entry of scheduleEntries) {
      const timeMatches = entry.match(/\d{1,2}:\d{2}/g)
      if (!timeMatches) continue

      // Strip full HH:MM matches before scanning for day numbers, so neither the hour
      // nor the minute (e.g. the "10" in "16:10hs") gets mistaken for a day of month.
      const entryWithoutTimes = entry.replace(/\d{1,2}:\d{2}/g, '')
      const nums = entryWithoutTimes.match(/\d+/g) || []
      const resolvedDays: ResolvedDay[] = []

      if (entry.toLowerCase().includes(' a ') && nums.length >= 2) {
        const start = parseInt(nums[0]!, 10)
        const end = parseInt(nums[nums.length - 1]!, 10)
        if (range && range.startMonth !== range.endMonth && start > end) {
          // Continuous range crossing the month boundary, e.g. "Jue 30 a Mié 5" across
          // "del 30 de Julio al 5 de Agosto": walk to month-end, then from day 1.
          const lastDay = daysInMonth(baseYear, range.startMonth)
          for (let d = start; d <= lastDay; d++) resolvedDays.push({ day: d, month: range.startMonth, yearOffset: 0 })
          for (let d = 1; d <= end; d++) {
            resolvedDays.push({ day: d, month: range.endMonth, yearOffset: range.endMonth < range.startMonth ? 1 : 0 })
          }
        } else {
          const month = range ? range.startMonth : new Date().getMonth()
          for (let d = start; d <= end; d++) resolvedDays.push({ day: d, month, yearOffset: 0 })
        }
      } else {
        for (const n of nums) {
          const d = parseInt(n, 10)
          if (d < 1 || d > 31) continue
          const resolved = resolveDay(d, range)
          if (resolved) resolvedDays.push(resolved)
        }
      }

      const seen = new Set<string>()
      for (const rd of resolvedDays) {
        const key = `${rd.month}-${rd.day}-${rd.yearOffset}`
        if (seen.has(key)) continue
        seen.add(key)

        for (const timeStr of timeMatches) {
          const dateObj = new Date(baseYear + rd.yearOffset, rd.month, rd.day)
          if (isNaN(dateObj.getTime())) continue

          flat.push({
            movieTitle: title.toUpperCase(),
            rating,
            synopsis: synopsis.trim(),
            poster: posterUrl,
            date: dateObj.toISOString().split('T')[0],
            time: timeStr.length === 4 ? `0${timeStr}:00` : `${timeStr}:00`,
          })
        }
      }
    }
  }

  const moviesByTitle = new Map<string, ScrapedMovie>()
  for (const s of flat) {
    if (!moviesByTitle.has(s.movieTitle)) {
      moviesByTitle.set(s.movieTitle, {
        title: s.movieTitle,
        rating: s.rating,
        duration: null,
        synopsis: s.synopsis || null,
        poster: s.poster || null,
        screenings: [],
      })
    }
    moviesByTitle.get(s.movieTitle)!.screenings.push({
      date: s.date,
      time: s.time,
      room: null,
      format: null,
    })
  }

  return Array.from(moviesByTitle.values())
}
