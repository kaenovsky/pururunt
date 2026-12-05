import 'server-only'
// Bulk TMDB enrichment run.
//
//   start → processBatch (repeatedly, driven by the admin page) → review → apply → (revert)
//
// Processing is a dry run: it only writes enrichment_proposals. `movies` is
// touched exclusively by applyRun/revertRun, and every change is logged in
// movie_changes with the run id so it can be undone field by field.

import { db } from '@/lib/db'
import { movies, enrichmentRuns, enrichmentProposals, movieChanges } from '@/lib/schema'
import { recordMovieChanges, sameFieldValue, coerceFieldValue, type AdminFilm } from '@/lib/admin-db'
import { fetchTmdbDetails, searchTmdb, type TmdbSearchCandidate } from '@/lib/scraper/tmdb'
import { isStablePosterUrl } from '@/lib/poster-url'
import {
  COMPARE_FIELDS, classify, columnToString, stringToColumn, normalize, fieldByColumn,
  DIRTY_TITLE_RE, cleanTitle, type CompareColumn,
} from './compare'
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'

export const BATCH_SIZE = 10

export { ISSUE_LABELS, type IssueCode } from './issue-labels'
import type { IssueCode } from './issue-labels'

type NewProposal = typeof enrichmentProposals.$inferInsert

// ── Start ──────────────────────────────────────────────────────────────────

export async function startRun() {
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(movies)
  const [run] = await db.insert(enrichmentRuns).values({ status: 'running', total }).returning()
  return run
}

// ── Process ────────────────────────────────────────────────────────────────

async function analyzeFilm(film: AdminFilm, duplicateIds: Map<number, number[]>, runId: number): Promise<NewProposal[]> {
  const out: NewProposal[] = []
  const issue = (issueCode: IssueCode, message: string, proposedValue: unknown = null) =>
    out.push({ runId, movieId: film.id, kind: 'issue', issueCode, message, proposedValue, status: 'pending' })

  if (DIRTY_TITLE_RE.test(film.title)) {
    issue('dirty_title', `Sugerido: "${cleanTitle(film.title).query}"`, { title: cleanTitle(film.title).query })
  }
  if (film.posterUrl && !isStablePosterUrl(film.posterUrl)) {
    issue('fragile_poster', `Alojado en ${safeHost(film.posterUrl)}: puede dejar de funcionar`)
  }

  if (!film.tmdbId) {
    const { query, year } = cleanTitle(film.title)
    let candidates: TmdbSearchCandidate[] = []
    try {
      candidates = (await searchTmdb(query, year ? Number(year) : undefined)).slice(0, 3)
    } catch {
      // search failure is not fatal; the issue still gets listed
    }
    issue('no_tmdb', candidates.length ? `${candidates.length} candidato(s) en TMDB` : 'Sin candidatos en TMDB', { candidates })
    if (!film.posterUrl) issue('no_poster', 'Sin póster y sin TMDB para completarlo')
    return out
  }

  const others = duplicateIds.get(film.tmdbId)?.filter((id) => id !== film.id) ?? []
  if (others.length) issue('duplicate_tmdb', `Mismo TMDB ID que la película #${others.join(', #')}`, { movieIds: others })

  const d = await fetchTmdbDetails(film.tmdbId)
  if (!d) {
    issue('tmdb_not_found', `TMDB no devolvió la película ${film.tmdbId}`)
    if (!film.posterUrl) issue('no_poster', 'Sin póster')
    return out
  }

  // Marker: this film was compared, so apply sets tmdb_synced_at even with no changes.
  out.push({ runId, movieId: film.id, kind: 'compared', status: 'accepted' })

  for (const f of COMPARE_FIELDS) {
    if (f.skipInBulk) continue
    const current = columnToString(film[f.column])
    const proposed = f.fromTmdb(d) ?? ''
    const status = classify(f.column, current, proposed)
    if (status === 'fill' || status === 'conflict') {
      out.push({
        runId, movieId: film.id, kind: status, field: f.column,
        currentValue: current, proposedValue: proposed,
        message: f.note?.(d, status) ?? null,
        // Empty fields are safe to fill; overwriting needs review unless TMDB owns the value.
        status: (status === 'fill' && !f.defaultOff) || (status === 'conflict' && f.tmdbOwned) ? 'accepted' : 'pending',
      })
    }
  }

  if (!film.synopsis && !d.synopsis) issue('not_spanish', 'TMDB no tiene sinopsis en español: completala a mano')
  if (!film.posterUrl && !d.posterUrl) issue('no_poster', 'Ni la base ni TMDB tienen póster')
  return out
}

function safeHost(url: string) {
  try {
    return new URL(url).hostname
  } catch {
    return 'una URL inválida'
  }
}

/**
 * Processes the next batch of films (ordered by id, offset = run.processed).
 * Safe against double-processing: the counter only advances if nobody else
 * moved it meanwhile, otherwise the whole batch rolls back.
 */
export async function processBatch(runId: number) {
  const [run] = await db.select().from(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
  if (!run) throw new Error('Corrida no encontrada')
  if (run.status !== 'running') return { processed: run.processed, total: run.total, done: true }

  const batch = await db.select().from(movies).orderBy(asc(movies.id)).limit(BATCH_SIZE).offset(run.processed)

  if (batch.length === 0) {
    await db.update(enrichmentRuns)
      .set({ status: 'reviewing', finishedAt: new Date(), total: run.processed })
      .where(eq(enrichmentRuns.id, runId))
    return { processed: run.processed, total: run.processed, done: true }
  }

  const dupRows = await db
    .select({ tmdbId: movies.tmdbId, ids: sql<number[]>`array_agg(${movies.id})` })
    .from(movies)
    .where(isNotNull(movies.tmdbId))
    .groupBy(movies.tmdbId)
    .having(sql`count(*) > 1`)
  const duplicateIds = new Map(dupRows.map((r) => [r.tmdbId!, r.ids]))

  const proposals = (await Promise.all(batch.map((f) => analyzeFilm(f, duplicateIds, runId)))).flat()
  const processed = run.processed + batch.length

  await db.transaction(async (tx) => {
    const moved = await tx.update(enrichmentRuns)
      .set({ processed, total: Math.max(run.total, processed) })
      .where(and(eq(enrichmentRuns.id, runId), eq(enrichmentRuns.processed, run.processed)))
      .returning({ id: enrichmentRuns.id })
    if (moved.length === 0) throw new Error('La corrida avanzó desde otra pestaña; recargá la página')
    if (proposals.length) await tx.insert(enrichmentProposals).values(proposals)
  })

  return { processed, total: Math.max(run.total, processed), done: false }
}

// ── Apply ──────────────────────────────────────────────────────────────────

export async function applyRun(runId: number) {
  const [run] = await db.select().from(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
  if (!run) throw new Error('Corrida no encontrada')
  if (run.status !== 'reviewing') throw new Error('Solo se puede aplicar una corrida terminada y sin aplicar')

  const accepted = await db.select().from(enrichmentProposals).where(and(
    eq(enrichmentProposals.runId, runId),
    eq(enrichmentProposals.status, 'accepted'),
    inArray(enrichmentProposals.kind, ['fill', 'conflict', 'compared']),
  ))

  const byMovie = new Map<number, typeof accepted>()
  for (const p of accepted) byMovie.set(p.movieId, [...(byMovie.get(p.movieId) ?? []), p])

  let changedFields = 0
  let skippedStale = 0

  await db.transaction(async (tx) => {
    const films = byMovie.size
      ? await tx.select().from(movies).where(inArray(movies.id, [...byMovie.keys()]))
      : []
    const now = new Date()

    for (const before of films) {
      const props = byMovie.get(before.id)!
      const update: Partial<AdminFilm> = { tmdbSyncedAt: now, updatedAt: now }
      const appliedIds: number[] = []
      const staleIds: number[] = []

      for (const p of props) {
        if (p.kind === 'compared') {
          appliedIds.push(p.id)
          continue
        }
        const column = p.field as CompareColumn
        // Skip if the film changed since the run looked at it (e.g. edited by hand).
        const nowValue = columnToString(before[column])
        if (normalize(column, nowValue) !== normalize(column, String(p.currentValue ?? ''))) {
          staleIds.push(p.id)
          continue
        }
        Object.assign(update, { [column]: stringToColumn(column, String(p.proposedValue ?? '')) })
        appliedIds.push(p.id)
      }

      const [after] = await tx.update(movies).set(update).where(eq(movies.id, before.id)).returning()
      changedFields += await recordMovieChanges(before, after, 'tmdb_run', runId, tx)
      skippedStale += staleIds.length

      if (appliedIds.length) {
        await tx.update(enrichmentProposals).set({ status: 'applied' }).where(inArray(enrichmentProposals.id, appliedIds))
      }
      if (staleIds.length) {
        await tx.update(enrichmentProposals)
          .set({ status: 'rejected', message: 'No se aplicó: el campo cambió después de la corrida' })
          .where(inArray(enrichmentProposals.id, staleIds))
      }
    }

    await tx.update(enrichmentRuns).set({ status: 'applied', appliedAt: now }).where(eq(enrichmentRuns.id, runId))
  })

  return { films: byMovie.size, changedFields, skippedStale }
}

// ── Revert ─────────────────────────────────────────────────────────────────

/**
 * Undoes a run field by field from movie_changes. A field is only restored if it
 * still holds the value the run wrote; later edits are left alone and reported.
 */
export async function revertRun(runId: number) {
  const [run] = await db.select().from(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
  if (!run) throw new Error('Corrida no encontrada')
  if (run.status !== 'applied') throw new Error('Solo se puede deshacer una corrida aplicada')

  const changes = await db.select().from(movieChanges)
    .where(and(eq(movieChanges.runId, runId), isNull(movieChanges.revertedAt)))

  const byMovie = new Map<number, typeof changes>()
  for (const c of changes) byMovie.set(c.movieId, [...(byMovie.get(c.movieId) ?? []), c])

  let restored = 0
  let kept = 0

  await db.transaction(async (tx) => {
    const films = byMovie.size ? await tx.select().from(movies).where(inArray(movies.id, [...byMovie.keys()])) : []
    const now = new Date()

    for (const before of films) {
      const update: Record<string, unknown> = {}
      const revertedIds: number[] = []
      for (const c of byMovie.get(before.id)!) {
        const key = c.field as keyof AdminFilm
        if (sameFieldValue(c.field, before[key], c.newValue)) {
          update[key] = coerceFieldValue(c.field, c.oldValue)
          revertedIds.push(c.id)
        } else {
          kept++
        }
      }
      if (!revertedIds.length) continue
      const [after] = await tx.update(movies).set({ ...update, updatedAt: now }).where(eq(movies.id, before.id)).returning()
      await recordMovieChanges(before, after, 'revert', runId, tx)
      await tx.update(movieChanges).set({ revertedAt: now }).where(inArray(movieChanges.id, revertedIds))
      restored += revertedIds.length
    }

    await tx.update(enrichmentRuns).set({ status: 'reverted' }).where(eq(enrichmentRuns.id, runId))
  })

  return { restored, kept }
}

// ── Review helpers ─────────────────────────────────────────────────────────

export async function setProposalStatus(runId: number, ids: number[], status: 'accepted' | 'rejected' | 'pending') {
  if (!ids.length) return
  await db.update(enrichmentProposals).set({ status })
    .where(and(eq(enrichmentProposals.runId, runId), inArray(enrichmentProposals.id, ids), inArray(enrichmentProposals.status, ['accepted', 'rejected', 'pending'])))
}

/** Bulk accept/reject every open proposal of a kind (optionally one field) in a run. */
export async function setProposalStatusWhere(runId: number, kind: 'fill' | 'conflict', field: string | null, status: 'accepted' | 'rejected') {
  await db.update(enrichmentProposals).set({ status }).where(and(
    eq(enrichmentProposals.runId, runId),
    eq(enrichmentProposals.kind, kind),
    field ? eq(enrichmentProposals.field, field) : undefined,
    inArray(enrichmentProposals.status, ['accepted', 'rejected', 'pending']),
  ))
}

export { fieldByColumn }

// ── Queries for the admin pages ────────────────────────────────────────────

export type ProposalKind = 'fill' | 'conflict' | 'issue'

export async function listRuns() {
  const runs = await db.select().from(enrichmentRuns).orderBy(sql`${enrichmentRuns.id} desc`).limit(30)
  const counts = runs.length
    ? await db
      .select({
        runId: enrichmentProposals.runId,
        kind: enrichmentProposals.kind,
        status: enrichmentProposals.status,
        n: sql<number>`count(*)::int`,
      })
      .from(enrichmentProposals)
      .where(inArray(enrichmentProposals.runId, runs.map((r) => r.id)))
      .groupBy(enrichmentProposals.runId, enrichmentProposals.kind, enrichmentProposals.status)
    : []
  return runs.map((r) => ({
    ...r,
    counts: counts.filter((c) => c.runId === r.id),
  }))
}

export async function getRun(runId: number) {
  const [run] = await db.select().from(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
  return run ?? null
}

/** Counts per kind / field / issue code / status, for tabs and filter chips. */
export async function getRunBreakdown(runId: number) {
  return db
    .select({
      kind: enrichmentProposals.kind,
      key: sql<string>`coalesce(${enrichmentProposals.field}, ${enrichmentProposals.issueCode})`,
      status: enrichmentProposals.status,
      n: sql<number>`count(*)::int`,
    })
    .from(enrichmentProposals)
    .where(and(eq(enrichmentProposals.runId, runId), inArray(enrichmentProposals.kind, ['fill', 'conflict', 'issue'])))
    .groupBy(enrichmentProposals.kind, sql`2`, enrichmentProposals.status)
}

export async function getProposals(runId: number, kind: ProposalKind, key: string | null, limit: number, offset: number) {
  const where = and(
    eq(enrichmentProposals.runId, runId),
    eq(enrichmentProposals.kind, kind),
    key ? sql`coalesce(${enrichmentProposals.field}, ${enrichmentProposals.issueCode}) = ${key}` : undefined,
  )
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        p: enrichmentProposals,
        title: movies.title,
        posterUrl: movies.posterUrl,
        tmdbId: movies.tmdbId,
      })
      .from(enrichmentProposals)
      .innerJoin(movies, eq(movies.id, enrichmentProposals.movieId))
      .where(where)
      .orderBy(asc(movies.title), asc(enrichmentProposals.id))
      .limit(limit)
      .offset(offset),
    db.select({ total: sql<number>`count(*)::int` }).from(enrichmentProposals).where(where),
  ])
  return { rows, total }
}

export async function getProposal(runId: number, proposalId: number) {
  const [p] = await db.select().from(enrichmentProposals)
    .where(and(eq(enrichmentProposals.id, proposalId), eq(enrichmentProposals.runId, runId)))
  return p ?? null
}

export async function markProposal(proposalId: number, status: 'applied' | 'rejected', message?: string) {
  await db.update(enrichmentProposals)
    .set({ status, ...(message ? { message } : {}) })
    .where(eq(enrichmentProposals.id, proposalId))
}

export async function deleteRun(runId: number) {
  const run = await getRun(runId)
  if (run && (run.status === 'applied')) throw new Error('No se puede descartar una corrida aplicada: deshacela primero')
  await db.delete(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
}
