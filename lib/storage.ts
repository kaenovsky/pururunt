import 'server-only'
import { put } from '@vercel/blob'

export { isStablePosterUrl } from './poster-url'

// Vercel Blob wrapper. Needs BLOB_READ_WRITE_TOKEN (created with the Blob store
// in the Vercel dashboard; `vercel env pull` brings it into .env locally).
//
//   posters/<movieId>-<suffix>.<ext>   public  — our own poster copies/uploads
//   snapshots/<timestamp>.json         private — DB snapshots (never public)

// Server actions on Vercel cap request bodies at ~4.5 MB; keep uploads under that.
const MAX_POSTER_BYTES = 4 * 1024 * 1024
const POSTER_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function isStorageConfigured() {
  return !!process.env.BLOB_READ_WRITE_TOKEN
}

// Always pass the read-write token explicitly. Otherwise the SDK prefers OIDC
// whenever VERCEL_OIDC_TOKEN (from `vercel env pull`) and BLOB_STORE_ID are both
// set, and the store's OIDC connection isn't enabled for Development.
const auth = () => ({ token: process.env.BLOB_READ_WRITE_TOKEN })

async function putPoster(movieId: number | 'new', body: Blob | ArrayBuffer, contentType: string) {
  const ext = POSTER_TYPES[contentType]
  if (!ext) throw new Error(`Formato no soportado: ${contentType}`)
  const { url } = await put(`posters/${movieId}.${ext}`, body, {
    ...auth(),
    access: 'public',
    contentType,
    addRandomSuffix: true, // new URL per upload, so caches never serve a stale poster
  })
  return url
}

/** Store a poster uploaded from the admin form. Returns its public URL. */
export async function uploadPoster(movieId: number | 'new', file: File) {
  if (file.size > MAX_POSTER_BYTES) throw new Error('El póster no puede pesar más de 4 MB')
  return putPoster(movieId, file, file.type)
}

/** Copy a poster from an external URL (e.g. a newsletter image) into our storage. */
export async function mirrorPoster(movieId: number | 'new', sourceUrl: string) {
  const res = await fetch(sourceUrl, { cache: 'no-store' })
  if (!res.ok) throw new Error(`No se pudo descargar el póster (${res.status})`)
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim()
  const buf = await res.arrayBuffer()
  if (buf.byteLength > MAX_POSTER_BYTES) throw new Error('El póster original pesa más de 4 MB')
  return putPoster(movieId, buf, contentType)
}

/** Save a JSON snapshot of DB data. Private: only readable with the token. */
export async function putSnapshot(name: string, data: unknown) {
  const { url, pathname } = await put(`snapshots/${name}.json`, JSON.stringify(data), {
    ...auth(),
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  })
  return { url, pathname }
}
