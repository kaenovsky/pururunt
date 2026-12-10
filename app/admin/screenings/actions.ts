'use server'
import {
  updateScreening, deleteScreening, reassignScreeningsMovie, createScreeningsBatch, type ScreeningBatchResult,
} from '@/lib/admin-db'
import { isDateStr, isTimeStr } from '@/lib/screening-dates'
import { getRoomsByCinema } from '@/lib/db'
import { requireAuth } from '@/lib/require-auth'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

export type CreateScreeningsState = { result?: ScreeningBatchResult; error?: string } | null

/** Many screenings at once: the form posts the expanded dates and the times. */
export async function createScreeningsAction(_prev: CreateScreeningsState, formData: FormData): Promise<CreateScreeningsState> {
  await requireAuth()

  const movieId = Number(formData.get('movieId'))
  const roomId  = Number(formData.get('roomId'))
  const dates   = [...new Set(formData.getAll('date').map(String))].filter(isDateStr).sort()
  const times   = [...new Set(formData.getAll('time').map(String))].filter(isTimeStr).sort()

  if (!movieId) return { error: 'Elegí una película' }
  if (!roomId) return { error: 'Elegí cine y sala' }
  if (!dates.length) return { error: 'No hay ninguna fecha' }
  if (!times.length) return { error: 'Agregá al menos un horario' }
  if (dates.length * times.length > 300) return { error: 'Son demasiadas funciones de una vez (máx. 300)' }

  try {
    const result = await createScreeningsBatch({
      movieId, roomId, dates, times,
      projectionFormat: ((formData.get('format') as string | null) ?? '').trim() || null,
    })
    revalidatePath('/admin/screenings')
    revalidatePath('/')
    return { result }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error creando las funciones' }
  }
}

export async function updateScreeningAction(id: number, formData: FormData) {
  await requireAuth()

  await updateScreening(id, {
    movieId:          Number(formData.get('movieId')),
    roomId:           Number(formData.get('roomId')),
    date:             formData.get('date')   as string,
    time:             formData.get('time')   as string,
    projectionFormat: (formData.get('format') as string) || null,
  })

  revalidatePath('/admin/screenings')
  revalidatePath('/')
  redirect('/admin/screenings')
}

export async function deleteScreeningAction(id: number) {
  await requireAuth()
  await deleteScreening(id)
  // No redirect: called from the list, which re-renders in place (keeps page/filters).
  revalidatePath('/admin/screenings')
  revalidatePath('/')
}

export async function getRoomsForCinemaAction(cinemaId: number) {
  await requireAuth()
  return getRoomsByCinema(cinemaId)
}

export async function reassignMovieAction(formData: FormData) {
  await requireAuth()

  const cinemaId    = Number(formData.get('cinemaId'))
  const fromMovieId = Number(formData.get('fromMovieId'))
  const toMovieId   = Number(formData.get('toMovieId'))

  if (!cinemaId || !fromMovieId || !toMovieId) throw new Error('Cinema, from film and to film are required')
  if (fromMovieId === toMovieId) throw new Error('Pick two different films')

  await reassignScreeningsMovie(cinemaId, fromMovieId, toMovieId)

  revalidatePath('/admin/screenings')
  revalidatePath('/')
  redirect('/admin/screenings')
}
