'use server'
import { requireAuth } from '@/lib/require-auth'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  startRun, processBatch, applyRun, revertRun, deleteRun,
  setProposalStatus, setProposalStatusWhere, getProposal, markProposal,
} from '@/lib/enrichment/run'
import { getAdminFilmById, updateMovie, recordMovieChanges } from '@/lib/admin-db'

const refresh = (runId: number) => {
  revalidatePath(`/admin/films/runs/${runId}`)
  revalidatePath('/admin/films/runs')
  revalidatePath('/admin/films')
}

export async function startRunAction() {
  await requireAuth()
  const run = await startRun()
  revalidatePath('/admin/films/runs')
  redirect(`/admin/films/runs/${run.id}`)
}

export async function processBatchAction(runId: number) {
  await requireAuth()
  const res = await processBatch(runId)
  if (res.done) refresh(runId)
  return res
}

export async function setProposalStatusAction(runId: number, ids: number[], status: 'accepted' | 'rejected' | 'pending') {
  await requireAuth()
  await setProposalStatus(runId, ids, status)
  refresh(runId)
}

export async function bulkStatusAction(runId: number, kind: 'fill' | 'conflict', field: string | null, status: 'accepted' | 'rejected') {
  await requireAuth()
  await setProposalStatusWhere(runId, kind, field, status)
  refresh(runId)
}

export async function applyRunAction(runId: number) {
  await requireAuth()
  const res = await applyRun(runId)
  refresh(runId)
  revalidatePath('/')
  return res
}

export async function revertRunAction(runId: number) {
  await requireAuth()
  const res = await revertRun(runId)
  refresh(runId)
  revalidatePath('/')
  return res
}

export async function discardRunAction(runId: number) {
  await requireAuth()
  await deleteRun(runId)
  revalidatePath('/admin/films/runs')
  redirect('/admin/films/runs')
}

// ── Issue resolution (writes the film right away, logged as a manual change) ──

type Result = { ok: true } | { error: string }

async function editFilm(movieId: number, data: Parameters<typeof updateMovie>[1]): Promise<Result> {
  const before = await getAdminFilmById(movieId)
  if (!before) return { error: 'Película no encontrada' }
  try {
    const after = await updateMovie(movieId, { ...data, manualEdit: true })
    if (after) await recordMovieChanges(before, after, 'manual')
    return { ok: true }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('movies_title_unique')) {
      return { error: 'Ya existe otra película con ese título: probablemente es un duplicado para fusionar' }
    }
    return { error: msg }
  }
}

export async function assignTmdbAction(runId: number, proposalId: number, tmdbId: number): Promise<Result> {
  await requireAuth()
  const p = await getProposal(runId, proposalId)
  if (!p || p.issueCode !== 'no_tmdb') return { error: 'Propuesta inválida' }
  const res = await editFilm(p.movieId, { tmdbId })
  if ('ok' in res) await markProposal(proposalId, 'applied', `TMDB asignado: ${tmdbId}. Completalo en la próxima corrida o desde la ficha.`)
  refresh(runId)
  return res
}

export async function applyCleanTitleAction(runId: number, proposalId: number): Promise<Result> {
  await requireAuth()
  const p = await getProposal(runId, proposalId)
  const title = (p?.proposedValue as { title?: string } | null)?.title
  if (!p || p.issueCode !== 'dirty_title' || !title) return { error: 'Propuesta inválida' }
  const res = await editFilm(p.movieId, { title })
  if ('ok' in res) await markProposal(proposalId, 'applied', `Título cambiado a "${title}"`)
  refresh(runId)
  return res
}

export async function dismissIssueAction(runId: number, proposalId: number) {
  await requireAuth()
  const p = await getProposal(runId, proposalId)
  if (p?.kind === 'issue') await markProposal(proposalId, 'rejected')
  refresh(runId)
}
