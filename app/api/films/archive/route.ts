import { NextResponse } from 'next/server'
import { publicJson } from '@/lib/api-response'
import { getArchivedMovies } from '@/lib/db'
import { isArchiveEra } from '@/lib/archive-facets'
import type { ArchiveFilters } from '@/lib/types'

export const revalidate = 3600

const DEFAULT_LIMIT = 24
const MAX_LIMIT = 48
/** Filtered lists come whole: the archive is a few hundred films. */
const MAX_FILTERED = 300

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const month = searchParams.get('month')
  const q = searchParams.get('q')?.trim()

  const era = searchParams.get('era')
  if (era && !isArchiveEra(era)) return NextResponse.json({ error: 'era must be recent, 2000s or classic' }, { status: 400 })
  const country = searchParams.get('country')?.toUpperCase()
  if (country && !/^[A-Z]{2}$/.test(country)) return NextResponse.json({ error: 'country must be an ISO alpha-2 code' }, { status: 400 })
  const filters: ArchiveFilters = {
    cinema: searchParams.get('cinema')?.slice(0, 100) || undefined,
    era: era || undefined,
    country: country || undefined,
    genre: searchParams.get('genre')?.slice(0, 50) || undefined,
  } as ArchiveFilters
  const filtered = Object.values(filters).some(Boolean)

  try {
    // Text search over the whole archive (the /films search box).
    if (q) {
      if (q.length > 100) return NextResponse.json({ error: 'q is too long' }, { status: 400 })
      const rows = await getArchivedMovies({ q, filters, limit: MAX_LIMIT + 1 })
      return publicJson({ films: rows.slice(0, MAX_LIMIT), hasMore: rows.length > MAX_LIMIT })
    }

    // A whole month at once (the /films accordion): no pagination needed.
    if (month !== null) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
      }
      const films = await getArchivedMovies({ month, filters })
      return publicJson({ films, hasMore: false })
    }

    if (filtered) {
      const rows = await getArchivedMovies({ filters, limit: MAX_FILTERED + 1 })
      return publicJson({ films: rows.slice(0, MAX_FILTERED), hasMore: rows.length > MAX_FILTERED })
    }

    const limit = Math.min(MAX_LIMIT, Math.max(1, Number(searchParams.get('limit')) || DEFAULT_LIMIT))
    const offset = Math.max(0, Number(searchParams.get('offset')) || 0)
    const rows = await getArchivedMovies({ limit: limit + 1, offset })
    const hasMore = rows.length > limit

    return publicJson({ films: rows.slice(0, limit), hasMore })
  } catch (error) {
    console.error('Database Error:', error)
    return NextResponse.json({ error: 'Error fetching film archive' }, { status: 500 })
  }
}
