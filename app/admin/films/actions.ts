'use server'
import {
  createMovie, updateMovie, deleteMovie, getAdminFilmById, recordMovieChanges,
  type CreateMovieInput,
} from '@/lib/admin-db'
import { requireAuth } from '@/lib/require-auth'
import { searchTmdb, type TmdbSearchCandidate } from '@/lib/scraper/tmdb'
import { uploadPoster, mirrorPoster, isStorageConfigured } from '@/lib/storage'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

const str = (fd: FormData, k: string) => ((fd.get(k) as string | null) ?? '').trim() || null
const num = (fd: FormData, k: string) => (fd.get(k) ? Number(fd.get(k)) : null)

function filmFromForm(fd: FormData): CreateMovieInput {
  const title = str(fd, 'title')
  if (!title) throw new Error('Title is required')
  const genres = (str(fd, 'genres') ?? '').split(',').map((g) => g.trim()).filter(Boolean)
  return {
    title,
    originalTitle:    str(fd, 'originalTitle'),
    posterUrl:        str(fd, 'posterUrl'),
    synopsis:         str(fd, 'synopsis'),
    rating:           str(fd, 'rating'),
    director:         str(fd, 'director'),
    country:          str(fd, 'country'),
    durationMinutes:  num(fd, 'duration'),
    tmdbId:           num(fd, 'tmdbId'),
    voteAverage:      str(fd, 'voteAverage'),
    originalLanguage: str(fd, 'originalLanguage')?.toLowerCase() ?? null,
    releaseDate:      str(fd, 'releaseDate'),
    genres:           genres.length ? genres : null,
    isFeatured:       fd.get('isFeatured') === 'on',
    isEvent:          fd.get('isEvent') === 'on',
    isSeries:         fd.get('isSeries') === 'on',
    manualEdit:       true,
    // Set when "Comparar con TMDB" was applied in the form.
    ...(fd.get('tmdbSynced') === '1' ? { tmdbSyncedAt: new Date() } : {}),
  }
}

export async function createFilmAction(formData: FormData) {
  await requireAuth()
  await createMovie(filmFromForm(formData))
  revalidatePath('/admin/films')
  revalidatePath('/')
  redirect('/admin/films')
}

export async function updateFilmAction(id: number, formData: FormData) {
  await requireAuth()
  const before = await getAdminFilmById(id)
  if (!before) throw new Error('Film not found')

  const after = await updateMovie(id, filmFromForm(formData))
  if (after) await recordMovieChanges(before, after, 'manual')

  revalidatePath('/admin/films')
  revalidatePath(`/film/${id}`)
  revalidatePath('/')
  redirect('/admin/films')
}

export async function deleteFilmAction(id: number) {
  await requireAuth()
  await deleteMovie(id)
  // No redirect: called from the list, which re-renders in place (keeps filters/page).
  revalidatePath('/admin/films')
  revalidatePath('/')
}

// --- Form helpers (called from the client) ---

export async function searchTmdbAction(query: string, year?: number, series = false): Promise<TmdbSearchCandidate[]> {
  await requireAuth()
  return searchTmdb(query, year, series)
}

type PosterResult = { url: string } | { error: string }

/** Uploads a poster file to our Blob store. The form saves the returned URL on submit. */
export async function uploadPosterAction(movieId: number | null, formData: FormData): Promise<PosterResult> {
  await requireAuth()
  if (!isStorageConfigured()) return { error: 'Falta BLOB_READ_WRITE_TOKEN' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'No se recibió ningún archivo' }
  try {
    return { url: await uploadPoster(movieId ?? 'new', file) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error subiendo el póster' }
  }
}

/** Copies an external poster (e.g. a newsletter image) into our Blob store. */
export async function mirrorPosterAction(movieId: number | null, sourceUrl: string): Promise<PosterResult> {
  await requireAuth()
  if (!isStorageConfigured()) return { error: 'Falta BLOB_READ_WRITE_TOKEN' }
  try {
    const { protocol } = new URL(sourceUrl)
    if (protocol !== 'https:' && protocol !== 'http:') return { error: 'URL inválida' }
    return { url: await mirrorPoster(movieId ?? 'new', sourceUrl) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error copiando el póster' }
  }
}
