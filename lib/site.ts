import type { Metadata } from 'next'

/** Canonical origin. The apex (foquito.ar) redirects here, and some crawlers don't follow redirects for previews. */
export const SITE_URL = 'https://www.foquito.ar'
export const SITE_NAME = 'foquito.ar'
export const SITE_TITLE = 'foquito.ar | Cines chiquitos de CABA'
export const SITE_DESCRIPTION = 'Cartelera de cines alternativos en la Ciudad de Buenos Aires. Pelis de autor, cine nacional, ciclos y festivales.'

/**
 * Open Graph fields every page should carry. Next merges metadata shallowly: a page that
 * sets `openGraph` replaces the layout's object entirely, so pages spread this in.
 * No `url` or images here: each page sets its own url, and images come from its
 * opengraph-image file (or the layout's fallback).
 */
export const baseOpenGraph = {
  siteName: SITE_NAME,
  locale: 'es_AR',
  type: 'website',
} satisfies Metadata['openGraph']

/** Up to `max` characters, cut at a word boundary. */
export function clip(text: string | null | undefined, max = 160): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  return t.slice(0, t.lastIndexOf(' ', max - 1)).replace(/[,.;:]$/, '') + '…'
}
