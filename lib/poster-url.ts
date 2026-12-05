// Shared (client + server): which poster hosts we trust long-term.

/** TMDB's CDN and our own Blob store. Anything else is a candidate for mirroring. */
export function isStablePosterUrl(url: string | null | undefined) {
  if (!url) return false
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && (hostname === 'image.tmdb.org' || hostname.endsWith('.public.blob.vercel-storage.com'))
  } catch {
    return false
  }
}
