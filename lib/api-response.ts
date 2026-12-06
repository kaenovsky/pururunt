import { NextResponse } from 'next/server'

// Public API responses are cached by the CDN for an hour (and served stale for a day
// while revalidating). Route handlers that read the query string run on every request,
// so without this every hit — including a flood of them — goes straight to Postgres.
export const PUBLIC_CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=86400'

/** JSON for a successful public API response, cacheable by the CDN. */
export function publicJson(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': PUBLIC_CACHE_CONTROL } })
}

/** A positive integer id from a path or query param, or null. */
export function parseId(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,10}$/.test(raw)) return null
  const n = Number(raw)
  return n > 0 && n <= 2147483647 ? n : null
}
