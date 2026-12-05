import 'server-only'
import { put } from '@vercel/blob'

// Vercel Blob wrapper. Needs BLOB_READ_WRITE_TOKEN (created with the Blob store
// in the Vercel dashboard; `vercel env pull` brings it into .env locally).
//
//   posters/<movieId>-<suffix>.<ext>   public  — our own poster copies/uploads
//   snapshots/<timestamp>.json         private — DB snapshots (never public)

const MAX_POSTER_BYTES = 5 * 1024 * 1024
const POSTER_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function isStorageConfigured() {
  return !!process.env.BLOB_READ_WRITE_TOKEN
}

/** Hosts we fully trust for posters; anything else is a candidate for mirroring. */
export function isStablePosterUrl(url: string | null | undefined) {
  if (!url) return false
  try {
    const { hostname } = new URL(url)
    return hostname === 'image.tmdb.org' || hostname.endsWith('.public.blob.vercel-storage.com')
  } catch {
    return false
  }
}

async function putPoster(movieId: number, body: Blob | ArrayBuffer, contentType: string) {
  const ext = POSTER_TYPES[contentType]
  if (!ext) throw new Error(`Formato no soportado: ${contentType}`)
  const { url } = await put(`posters/${movieId}.${ext}`, body, {
    access: 'public',
    contentType,
    addRandomSuffix: true, // new URL per upload, so caches never serve a stale poster
  })
  return url
}

/** Store a poster uploaded from the admin form. Returns its public URL. */
export async function uploadPoster(movieId: number, file: File) {
  if (file.size > MAX_POSTER_BYTES) throw new Error('El póster no puede pesar más de 5 MB')
  return putPoster(movieId, file, file.type)
}

/** Copy a poster from an external URL (e.g. a newsletter image) into our storage. */
export async function mirrorPoster(movieId: number, sourceUrl: string) {
  const res = await fetch(sourceUrl, { cache: 'no-store' })
  if (!res.ok) throw new Error(`No se pudo descargar el póster (${res.status})`)
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim()
  const buf = await res.arrayBuffer()
  if (buf.byteLength > MAX_POSTER_BYTES) throw new Error('El póster original pesa más de 5 MB')
  return putPoster(movieId, buf, contentType)
}

/** Save a JSON snapshot of DB data. Private: only readable with the token. */
export async function putSnapshot(name: string, data: unknown) {
  const { url, pathname } = await put(`snapshots/${name}.json`, JSON.stringify(data), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  })
  return { url, pathname }
}
