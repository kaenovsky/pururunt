import { NextResponse } from 'next/server'
import { publicJson } from '@/lib/api-response'
import { getArchivedMovies } from '@/lib/db'

export const revalidate = 3600

const DEFAULT_LIMIT = 24
const MAX_LIMIT = 48

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const month = searchParams.get('month')
  const q = searchParams.get('q')?.trim()

  try {
    // Text search over the whole archive (the /films search box).
    if (q) {
      if (q.length > 100) return NextResponse.json({ error: 'q is too long' }, { status: 400 })
      const rows = await getArchivedMovies({ q, limit: MAX_LIMIT + 1 })
      return publicJson({ films: rows.slice(0, MAX_LIMIT), hasMore: rows.length > MAX_LIMIT })
    }

    // A whole month at once (the /films accordion): no pagination needed.
    if (month !== null) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
      }
      const films = await getArchivedMovies({ month })
      return publicJson({ films, hasMore: false })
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
