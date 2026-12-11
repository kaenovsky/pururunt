import 'server-only'
// Bulk TMDB enrichment run.
//
//   start → processBatch (repeatedly, driven by the admin page) → review → apply → (revert)
//
// Processing is a dry run: it only writes enrichment_proposals. `movies` is
// touched exclusively by applyRun/revertRun, and every change is logged in
// movie_changes with the run id so it can be undone field by field.

import { db, AR_TODAY } from '@/lib/db'
import { movies, screenings, rooms, cinemas, enrichmentRuns, enrichmentProposals, movieChanges } from '@/lib/schema'
import { recordMovieChanges, dropScreeningsTakenBy, sameFieldValue, coerceFieldValue, type AdminFilm } from '@/lib/admin-db'
import { fetchTmdbDetails, type TmdbDetails } from '@/lib/scraper/tmdb'
import { isStorageConfigured, mirrorPoster } from '@/lib/storage'
import { assessMatch, findMatch, type Candidate, type FilmContext } from './match'
import { decide } from './rules'
import { isStablePosterUrl } from '@/lib/poster-url'
import {
  COMPARE_FIELDS, classify, columnToString, stringToColumn, normalize, fieldByColumn,
  DIRTY_TITLE_RE, cleanTitle, type CompareColumn,
} from './compare'
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'

// Smaller than before: films without a trusted match search TMDB and may ask the LLM.
export const BATCH_SIZE = 5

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
//
// Every proposal leaves processing already decided (accepted/rejected) by the
// rules in rules.ts or by the LLM in match.ts, with decided_by + a reason in
// `message`. Only what neither can settle stays pending for a human.

type Ctx = { runId: number; duplicateIds: Map<number, number[]>; screeningYears: Map<number, number> }
// A film is in screeningYears iff it has at least one screening.

/** trusted: the tmdbId was chosen by the editor, so don't second-guess it. */
async function analyzeFilm(film: AdminFilm, ctx: Ctx, opts: { trusted?: boolean } = {}): Promise<NewProposal[]> {
  const { runId } = ctx
  const out: NewProposal[] = []
  const issue = (issueCode: IssueCode, message: string, proposedValue: unknown = null, auto?: 'accepted') =>
    out.push({
      runId, movieId: film.id, kind: 'issue', issueCode, message, proposedValue,
      status: auto ?? 'pending', decidedBy: auto ? 'rule' : null,
    })

  // No screenings → never shown on the site; almost always a bad scrape or a duplicate.
  // Don't spend TMDB/LLM calls on it: just offer to delete it.
  if (!opts.trusted && !ctx.screeningYears.has(film.id)) {
    issue('no_screenings', film.manualEdit ? 'Sin funciones (editada a mano: revisala antes de borrar)' : 'Sin funciones: probablemente basura o carga duplicada',
      { tmdbId: film.tmdbId, manualEdit: !!film.manualEdit })
    return out
  }

  // Events (festivals, cycles) aren't films, and series match against TMDB TV, which
  // the movie search can't do: nothing to look up.
  if (film.isEvent || film.isSeries) return out

  if (DIRTY_TITLE_RE.test(film.title)) {
    const clean = cleanTitle(film.title).query
    issue('dirty_title', `Se limpia a "${clean}"`, { title: clean }, 'accepted')
  }

  const fc: FilmContext = {
    id: film.id, title: film.title, originalTitle: film.originalTitle, director: film.director,
    durationMinutes: film.durationMinutes, synopsis: film.synopsis,
    screeningYear: ctx.screeningYears.get(film.id) ?? null,
  }

  // ── Which TMDB entry is this film? ──
  let d: TmdbDetails | null = null
  let tmdbId = film.tmdbId
  // proposed = null means "not on TMDB": always left for the editor to confirm.
  const matchProposal = (proposed: number | null, status: 'accepted' | 'pending', decidedBy: 'rule' | 'ai', message: string) =>
    out.push({
      runId, movieId: film.id, kind: 'match', field: 'tmdbId', issueCode: proposed == null ? 'not_on_tmdb' : null,
      currentValue: film.tmdbId, proposedValue: proposed, status, decidedBy, message,
    })

  if (film.tmdbId) {
    d = await fetchTmdbDetails(film.tmdbId)
    const check = d ? assessMatch(fc, d) : { ok: false, reasons: [`TMDB no devolvió la película ${film.tmdbId}`] }
    if (!check.ok && !(opts.trusted && d)) {
      const found = await findMatch(fc)
      const why = `El TMDB asignado parece otra película: ${check.reasons.join('; ')}.`
      if (found.kind === 'match' && found.tmdbId === film.tmdbId && d) {
        // Re-checked and it is the right one after all; fields below will fix our data.
      } else if (found.kind === 'match') {
        matchProposal(found.tmdbId, found.confident ? 'accepted' : 'pending', found.by,
          `${why} Se reasigna a "${found.candidate.title}" (${found.candidate.year ?? '?'}): ${found.reason}${found.doubt ? ` — Revisar: ${found.doubt}` : ''}`)
        d = found.candidate.details
        tmdbId = found.tmdbId
      } else if (found.kind === 'none') {
        matchProposal(null, 'pending', found.by, `${why} No se encontró la correcta: ¿no está en TMDB? (${found.reason})`)
        return out
      } else {
        issue('wrong_tmdb', `${why} ${found.reason}`, { candidates: slimCandidates(found.candidates) })
        return out
      }
    }
  } else if (film.tmdbSyncedAt) {
    // Already confirmed as "not on TMDB" in an earlier run.
    if (!film.posterUrl) issue('no_poster', 'Sin póster y no está en TMDB')
    return out
  } else {
    const found = await findMatch(fc)
    if (found.kind === 'match') {
      matchProposal(found.tmdbId, found.confident ? 'accepted' : 'pending', found.by,
        `Encontrada: "${found.candidate.title}" (${found.candidate.year ?? '?'}). ${found.reason}${found.doubt ? ` — Revisar: ${found.doubt}` : ''}`)
      d = found.candidate.details
      tmdbId = found.tmdbId
    } else if (found.kind === 'none') {
      matchProposal(null, 'pending', found.by, `No está en TMDB: ${found.reason}`)
      if (!film.posterUrl) issue('no_poster', 'Sin póster y sin TMDB para completarlo')
      return out
    } else {
      issue('no_tmdb', found.reason, { candidates: slimCandidates(found.candidates) })
      if (!film.posterUrl) issue('no_poster', 'Sin póster y sin TMDB para completarlo')
      return out
    }
  }
  if (!d || !tmdbId) return out

  const others = ctx.duplicateIds.get(tmdbId)?.filter((id) => id !== film.id) ?? []
  if (others.length) issue('duplicate_tmdb', `Mismo TMDB ID que la película #${others.join(', #')}`, { movieIds: others })

  // Marker: this film was compared, so apply sets tmdb_synced_at even with no changes.
  out.push({ runId, movieId: film.id, kind: 'compared', status: 'accepted', decidedBy: 'rule' })

  // ── Field by field ──
  let posterReplaced = false
  for (const f of COMPARE_FIELDS) {
    if (f.skipInBulk) continue
    const current = columnToString(film[f.column])
    const proposed = f.fromTmdb(d) ?? ''
    const status = classify(f.column, current, proposed)
    if (status !== 'fill' && status !== 'conflict') continue
    let decision = decide(status, f.column, current, proposed, d)
    // A hand-reviewed film keeps the poster the cinema uses; external ones get mirrored instead.
    if (f.column === 'posterUrl' && status === 'conflict' && film.manualEdit && decision.status === 'accepted') {
      decision = { status: 'rejected', reason: 'Edición manual: se mantiene el póster del cine' }
    }
    if (f.column === 'posterUrl' && decision.status === 'accepted') posterReplaced = true
    out.push({
      runId, movieId: film.id, kind: status, field: f.column,
      currentValue: current, proposedValue: decision.value ?? proposed,
      message: decision.reason, status: decision.status, decidedBy: 'rule',
    })
  }

  if (film.posterUrl && !posterReplaced && !isStablePosterUrl(film.posterUrl)) {
    issue('fragile_poster', `Alojado en ${safeHost(film.posterUrl)}: se copia a foquito`, { url: film.posterUrl }, 'accepted')
  }
  if (!film.synopsis && !d.synopsis) issue('not_spanish', 'TMDB no tiene sinopsis en español: completala a mano')
  if (!film.posterUrl && !d.posterUrl) issue('no_poster', 'Ni la base ni TMDB tienen póster')
  return out
}

const slimCandidates = (cs: Candidate[]) =>
  cs.slice(0, 4).map((c) => ({ id: c.id, title: c.title, year: c.year, director: c.director, runtime: c.runtime, posterUrl: c.posterUrl }))

function safeHost(url: string) {
  try {
    return new URL(url).hostname
  } catch {
    return 'una URL inválida'
  }
}

async function buildCtx(runId: number, movieIds: number[]): Promise<Ctx> {
  const dupRows = await db
    .select({ tmdbId: movies.tmdbId, ids: sql<number[]>`array_agg(${movies.id})` })
    .from(movies)
    .where(isNotNull(movies.tmdbId))
    .groupBy(movies.tmdbId)
    .having(sql`count(*) > 1`)
  const yearRows = movieIds.length
    ? await db
      .select({ movieId: screenings.movieId, year: sql<number>`extract(year from min(${screenings.date}))::int` })
      .from(screenings)
      .where(inArray(screenings.movieId, movieIds))
      .groupBy(screenings.movieId)
    : []
  return {
    runId,
    duplicateIds: new Map(dupRows.map((r) => [r.tmdbId!, r.ids])),
    screeningYears: new Map(yearRows.map((r) => [r.movieId!, r.year])),
  }
}

/**
 * After processing: films that would end up sharing a TMDB id because of this
 * run's (re)matches — with each other or with a film that already has it.
 */
async function flagNewDuplicates(runId: number) {
  const matches = await db.select().from(enrichmentProposals).where(and(
    eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.kind, 'match'),
    sql`jsonb_typeof(${enrichmentProposals.proposedValue}) = 'number'`,
  ))
  if (!matches.length) return
  const ids = [...new Set(matches.map((m) => Number(m.proposedValue)))]
  const existing = await db.select({ id: movies.id, tmdbId: movies.tmdbId }).from(movies).where(inArray(movies.tmdbId, ids))
  const owners = new Map<number, Set<number>>()
  const add = (tmdbId: number, movieId: number) => owners.set(tmdbId, (owners.get(tmdbId) ?? new Set()).add(movieId))
  for (const e of existing) add(e.tmdbId!, e.id)
  for (const m of matches) add(Number(m.proposedValue), m.movieId)
  // A film being re-matched away from an id no longer owns it.
  for (const m of matches) if (m.currentValue != null) owners.get(Number(m.currentValue))?.delete(m.movieId)

  // Keeper per TMDB id: the film that already had it, else the one with most screenings.
  const involved = [...new Set([...owners.values()].flatMap((set) => [...set]))]
  const counts = new Map((involved.length ? await db
    .select({ movieId: screenings.movieId, n: sql<number>`count(*)::int` }).from(screenings)
    .where(inArray(screenings.movieId, involved)).groupBy(screenings.movieId) : []).map((r) => [r.movieId!, r.n]))
  const titles = new Map((involved.length ? await db.select({ id: movies.id, title: movies.title }).from(movies).where(inArray(movies.id, involved)) : []).map((r) => [r.id, r.title]))
  const keeperOf = (tmdbId: number) => {
    const set = [...(owners.get(tmdbId) ?? [])]
    const already = existing.find((e) => e.tmdbId === tmdbId && set.includes(e.id))
    if (already) return already.id
    return set.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a - b)[0]
  }

  const rows: NewProposal[] = []
  for (const m of matches) {
    const tmdbId = Number(m.proposedValue)
    const keeper = keeperOf(tmdbId)
    if (keeper !== m.movieId && (owners.get(tmdbId)?.size ?? 0) > 1) {
      const doubt = `ya está cargada como "${titles.get(keeper)}" (#${keeper}, ${counts.get(keeper) ?? 0} funciones): si es la misma, fusioná esta en esa`
      await db.update(enrichmentProposals).set({
        status: 'pending',
        message: m.message?.includes(' — Revisar: ') ? `${m.message}; ${doubt}` : `${m.message ?? ''} — Revisar: ${doubt}`,
      }).where(eq(enrichmentProposals.id, m.id))
    }
    const others = [...(owners.get(tmdbId) ?? [])].filter((id) => id !== m.movieId)
    if (others.length) {
      rows.push({
        runId, movieId: m.movieId, kind: 'issue', issueCode: 'duplicate_tmdb', status: 'pending',
        message: `Con este TMDB queda igual que la película #${others.join(', #')}: posible duplicado`, proposedValue: { movieIds: others },
      })
    }
  }
  if (rows.length) await db.insert(enrichmentProposals).values(rows)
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
    await flagNewDuplicates(runId)
    await db.update(enrichmentRuns)
      .set({ status: 'reviewing', finishedAt: new Date(), total: run.processed })
      .where(eq(enrichmentRuns.id, runId))
    return { processed: run.processed, total: run.processed, done: true }
  }

  const ctx = await buildCtx(runId, batch.map((f) => f.id))
  const proposals = (await Promise.all(batch.map((f) => analyzeFilm(f, ctx)))).flat()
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

  const all = await db.select().from(enrichmentProposals).where(eq(enrichmentProposals.runId, runId))
  // Field proposals compared against a NEW TMDB entry only count if that re-match is accepted.
  const matchByMovie = new Map(all.filter((p) => p.kind === 'match').map((p) => [p.movieId, p]))
  const accepted = all.filter((p) => p.status === 'accepted' && ['fill', 'conflict', 'compared', 'match', 'issue'].includes(p.kind))

  const byMovie = new Map<number, typeof accepted>()
  for (const p of accepted) byMovie.set(p.movieId, [...(byMovie.get(p.movieId) ?? []), p])

  // Copy external posters to Blob before the transaction (network, can't roll back anyway).
  const mirrored = new Map<number, { url: string; from: string }>()
  const mirrorFailed: number[] = []
  if (isStorageConfigured()) {
    for (const p of accepted.filter((p) => p.kind === 'issue' && p.issueCode === 'fragile_poster')) {
      const from = (p.proposedValue as { url?: string } | null)?.url
      if (!from) continue
      try {
        mirrored.set(p.id, { url: await mirrorPoster(p.movieId, from), from })
      } catch {
        mirrorFailed.push(p.id)
      }
    }
  }

  let changedFields = 0
  let skippedStale = 0

  await db.transaction(async (tx) => {
    const films = byMovie.size ? await tx.select().from(movies).where(inArray(movies.id, [...byMovie.keys()])) : []
    const now = new Date()

    for (const before of films) {
      const props = byMovie.get(before.id)!
      const match = matchByMovie.get(before.id)
      const update: Partial<AdminFilm> = { updatedAt: now }
      const appliedIds: number[] = []
      const skipped = new Map<number, string>()

      // Field proposals (and the "compared" mark) were built against a new TMDB entry
      // when there's a match proposal: they only count if that match is accepted.
      const matchOpen = !!match && match.status !== 'accepted' && match.proposedValue != null

      for (const p of props) {
        if (p.kind === 'compared') {
          if (matchOpen) {
            skipped.set(p.id, 'No se aplicó: depende de reasignar el TMDB, que no se aceptó')
            continue
          }
          update.tmdbSyncedAt = now
          appliedIds.push(p.id)
        } else if (p.kind === 'match') {
          if ((before.tmdbId ?? null) !== (p.currentValue ?? null)) {
            skipped.set(p.id, 'No se aplicó: el TMDB ID cambió después de la corrida')
            continue
          }
          const id = p.proposedValue == null ? null : Number(p.proposedValue)
          update.tmdbId = id
          // tmdb_id null + tmdb_synced_at set = confirmed "not on TMDB"; later runs skip it.
          update.tmdbSyncedAt = now
          appliedIds.push(p.id)
        } else if (p.kind === 'issue') {
          if (p.issueCode === 'dirty_title') {
            const title = (p.proposedValue as { title?: string } | null)?.title
            const [clash] = title ? await tx.select({ id: movies.id }).from(movies).where(eq(movies.title, title)) : []
            if (!title || clash) {
              skipped.set(p.id, 'No se limpió: ya existe una película con ese título (posible duplicado)')
              continue
            }
            update.title = title
            appliedIds.push(p.id)
          } else if (p.issueCode === 'fragile_poster') {
            const m = mirrored.get(p.id)
            if (!m || before.posterUrl !== m.from) {
              skipped.set(p.id, mirrorFailed.includes(p.id) ? 'No se pudo copiar el póster' : 'No se copió el póster')
              continue
            }
            update.posterUrl = m.url
            appliedIds.push(p.id)
          }
          // other issues are informative; accepting them does nothing
        } else {
          if (matchOpen) {
            skipped.set(p.id, 'No se aplicó: depende de reasignar el TMDB, que no se aceptó')
            continue
          }
          const column = p.field as CompareColumn
          // Skip if the film changed since the run looked at it (e.g. edited by hand).
          if (normalize(column, columnToString(before[column])) !== normalize(column, String(p.currentValue ?? ''))) {
            skipped.set(p.id, 'No se aplicó: el campo cambió después de la corrida')
            continue
          }
          Object.assign(update, { [column]: stringToColumn(column, String(p.proposedValue ?? '')) })
          appliedIds.push(p.id)
        }
      }

      const [after] = await tx.update(movies).set(update).where(eq(movies.id, before.id)).returning()
      changedFields += await recordMovieChanges(before, after, 'tmdb_run', runId, tx)
      skippedStale += skipped.size

      if (appliedIds.length) {
        await tx.update(enrichmentProposals).set({ status: 'applied' }).where(inArray(enrichmentProposals.id, appliedIds))
      }
      for (const [id, message] of skipped) {
        await tx.update(enrichmentProposals).set({ status: 'rejected', message }).where(eq(enrichmentProposals.id, id))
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
          // Back to "no TMDB": clear the sync mark too, or the next run would read it as "not on TMDB".
          if (c.field === 'tmdbId' && c.oldValue == null) update.tmdbSyncedAt = null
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

    // "Not on TMDB" confirmations don't change any audited field; undo them via their proposals.
    const notOnTmdb = await tx.select({ movieId: enrichmentProposals.movieId }).from(enrichmentProposals).where(and(
      eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.kind, 'match'),
      eq(enrichmentProposals.status, 'applied'), sql`${enrichmentProposals.proposedValue} is null or ${enrichmentProposals.proposedValue} = 'null'::jsonb`,
    ))
    if (notOnTmdb.length) {
      await tx.update(movies).set({ tmdbSyncedAt: null })
        .where(and(inArray(movies.id, notOnTmdb.map((r) => r.movieId)), isNull(movies.tmdbId)))
    }

    await tx.update(enrichmentRuns).set({ status: 'reverted' }).where(eq(enrichmentRuns.id, runId))
  })

  return { restored, kept }
}

// ── Resolving TMDB matches by hand ─────────────────────────────────────────
//
// While the run is being reviewed, decisions only change proposals (applied with
// the run). Once the run is applied, they write the film right away, logged under
// the run so "Deshacer corrida" still undoes them.

export type MatchDecision =
  | { type: 'accept' }      // "sí, es esta" / "confirmo que no está en TMDB"
  | { type: 'reject' }      // "no es esta": the film stays as it was
  | { type: 'pending' }     // undo a decision (only before applying)
  | { type: 'not_on_tmdb' }
  | { type: 'assign'; tmdbId: number }

export async function resolveMatch(runId: number, proposalId: number, decision: MatchDecision): Promise<string> {
  const run = await getRun(runId)
  const p = await getProposal(runId, proposalId)
  if (!run || !p || p.kind !== 'match') throw new Error('Propuesta inválida')
  if (run.status !== 'reviewing' && run.status !== 'applied') throw new Error('La corrida ya no se puede editar')
  if (run.status === 'applied' && p.status === 'applied') throw new Error('Ya se aplicó: cambialo desde la ficha')

  const setMatch = (values: Partial<NewProposal>) =>
    db.update(enrichmentProposals).set({ decidedBy: 'user', ...values }).where(eq(enrichmentProposals.id, p.id))

  if (decision.type === 'reject') {
    await setMatch({ status: 'rejected' })
    return 'Sugerencia descartada: la peli queda como estaba'
  }
  if (decision.type === 'pending') {
    if (run.status === 'applied') throw new Error('Con la corrida aplicada no se puede volver atrás desde acá')
    await setMatch({ status: 'pending' })
    return 'Vuelve a pendiente'
  }

  const target: number | null =
    decision.type === 'assign' ? decision.tmdbId
    : decision.type === 'not_on_tmdb' ? null
    : p.proposedValue == null ? null : Number(p.proposedValue)
  const changedTarget = target !== (p.proposedValue == null ? null : Number(p.proposedValue))
  const message = target == null ? 'Confirmado a mano: no está en TMDB' : changedTarget ? `TMDB ${target} asignado a mano` : 'Confirmado a mano'

  const [film] = await db.select().from(movies).where(eq(movies.id, p.movieId))
  if (!film) throw new Error('La película ya no existe')

  // Field proposals have to be (re)built against the chosen TMDB entry.
  const fresh = target != null
    ? (await analyzeFilm({ ...film, tmdbId: target }, await buildCtx(runId, [film.id]), { trusted: true })).filter((x) => x.kind !== 'match')
    : []
  if (target != null && !fresh.some((x) => x.kind === 'compared')) throw new Error(`TMDB no devolvió la película ${target}`)

  if (run.status === 'reviewing') {
    await db.transaction(async (tx) => {
      if (changedTarget || target == null) {
        await tx.delete(enrichmentProposals).where(and(
          eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.movieId, film.id),
          sql`${enrichmentProposals.kind} <> 'match'`,
        ))
        if (fresh.length) await tx.insert(enrichmentProposals).values(fresh)
      }
      await tx.update(enrichmentProposals)
        .set({ status: 'accepted', decidedBy: 'user', proposedValue: target, issueCode: target == null ? 'not_on_tmdb' : null, message })
        .where(eq(enrichmentProposals.id, p.id))
    })
    return target == null ? 'Se marca como "no está en TMDB" al aplicar' : 'Se asigna al aplicar la corrida'
  }

  // Run already applied → write now.
  if ((film.tmdbId ?? null) !== (p.currentValue == null ? null : Number(p.currentValue))) {
    throw new Error('El TMDB de la peli cambió después de la corrida: revisala desde la ficha')
  }
  const now = new Date()
  const update: Partial<AdminFilm> = { tmdbId: target, tmdbSyncedAt: now, updatedAt: now }
  for (const x of fresh) {
    if ((x.kind === 'fill' || x.kind === 'conflict') && x.status === 'accepted') {
      const column = x.field as CompareColumn
      Object.assign(update, { [column]: stringToColumn(column, String(x.proposedValue ?? '')) })
      x.status = 'applied'
    } else if (x.kind === 'compared') {
      x.status = 'applied'
    } else if (x.kind === 'issue' && x.status === 'accepted') {
      x.status = 'pending' // title cleanup / poster copy: resolve from the issues tab
    }
  }
  let fields = 0
  await db.transaction(async (tx) => {
    await tx.delete(enrichmentProposals).where(and(
      eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.movieId, film.id),
      sql`${enrichmentProposals.kind} <> 'match'`, sql`${enrichmentProposals.status} <> 'applied'`,
    ))
    if (fresh.length) await tx.insert(enrichmentProposals).values(fresh)
    const [after] = await tx.update(movies).set(update).where(eq(movies.id, film.id)).returning()
    fields = await recordMovieChanges(film, after, 'tmdb_run', runId, tx)
    await tx.update(enrichmentProposals)
      .set({ status: 'applied', decidedBy: 'user', proposedValue: target, issueCode: target == null ? 'not_on_tmdb' : null, message })
      .where(eq(enrichmentProposals.id, p.id))
  })
  return target == null ? 'Marcada como "no está en TMDB"' : `Asignada y completada (${fields} campos)`
}

/** What the editor needs to judge a match: our film, its screenings, and the TMDB suggestion. */
export async function getMatchReview(runId: number, movieIds: number[], tmdbIds: number[]) {
  if (!movieIds.length) movieIds = [-1]
  const [films, stats, details] = await Promise.all([
    db.select({
      id: movies.id, director: movies.director, durationMinutes: movies.durationMinutes,
      synopsis: movies.synopsis, originalTitle: movies.originalTitle, manualEdit: movies.manualEdit, tmdbId: movies.tmdbId,
    }).from(movies).where(inArray(movies.id, movieIds)),
    db.select({
      movieId: screenings.movieId,
      total: sql<number>`count(*)::int`,
      upcoming: sql<number>`count(*) filter (where ${screenings.date} >= ${AR_TODAY})::int`,
      first: sql<string>`min(${screenings.date})::text`,
      last: sql<string>`max(${screenings.date})::text`,
      cinemas: sql<string>`string_agg(distinct ${cinemas.name}, ', ')`,
    })
      .from(screenings)
      .leftJoin(rooms, eq(rooms.id, screenings.roomId))
      .leftJoin(cinemas, eq(cinemas.id, rooms.cinemaId))
      .where(inArray(screenings.movieId, movieIds))
      .groupBy(screenings.movieId),
    Promise.all([...new Set(tmdbIds)].map(async (id) => [id, await fetchTmdbDetails(id).catch(() => null)] as const)),
  ])
  const statsBy = new Map(stats.map((s) => [s.movieId!, s]))

  // Other films that have (or would get, in this run) the same TMDB id → merge candidates.
  const ids = [...new Set(tmdbIds)]
  const holders = ids.length ? await db
    .select({ id: movies.id, title: movies.title, tmdbId: movies.tmdbId }).from(movies).where(inArray(movies.tmdbId, ids)) : []
  const claimers = ids.length ? await db
    .select({ id: movies.id, title: movies.title, tmdbId: sql<number>`(${enrichmentProposals.proposedValue})::text::int` })
    .from(enrichmentProposals).innerJoin(movies, eq(movies.id, enrichmentProposals.movieId))
    .where(and(eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.kind, 'match'),
      sql`jsonb_typeof(${enrichmentProposals.proposedValue}) = 'number'`,
      inArray(sql`(${enrichmentProposals.proposedValue})::text::int`, ids))) : []
  const others = [...new Map([...holders, ...claimers].map((h) => [h.id, h])).values()]
  const otherCounts = new Map((others.length ? await db
    .select({ movieId: screenings.movieId, n: sql<number>`count(*)::int` }).from(screenings)
    .where(inArray(screenings.movieId, others.map((o) => o.id))).groupBy(screenings.movieId) : []).map((r) => [r.movieId!, r.n]))
  const sameTmdb = new Map<number, { id: number; title: string; screenings: number }[]>()
  for (const o of others) {
    sameTmdb.set(o.tmdbId!, [...(sameTmdb.get(o.tmdbId!) ?? []), { id: o.id, title: o.title, screenings: otherCounts.get(o.id) ?? 0 }])
  }

  return {
    sameTmdb,
    films: new Map(films.map((f) => [f.id, { ...f, screenings: statsBy.get(f.id) ?? null }])),
    tmdb: new Map(details.filter(([, d]) => d).map(([id, d]) => [id, {
      id, title: d!.title, originalTitle: d!.originalTitle, year: d!.releaseDate?.slice(0, 4) ?? null,
      director: d!.director, runtime: d!.runtime, posterUrl: d!.posterUrl, synopsis: d!.synopsis,
    }])),
  }
}

export type MatchReview = Awaited<ReturnType<typeof getMatchReview>>
export type MatchReviewFilm = MatchReview['films'] extends Map<number, infer F> ? F : never

/**
 * Merges a duplicate into the film to keep: moves its screenings, fills the
 * keeper's empty fields from it, and deletes it. Screenings the keeper already has
 * at the same room and time are dropped instead of moved.
 */
export async function mergeFilm(sourceId: number, targetId: number) {
  if (sourceId === targetId) throw new Error('Es la misma película')
  return db.transaction(async (tx) => {
    const [source] = await tx.select().from(movies).where(eq(movies.id, sourceId))
    const [target] = await tx.select().from(movies).where(eq(movies.id, targetId))
    if (!source || !target) throw new Error('Película no encontrada')
    await dropScreeningsTakenBy(tx, sourceId, targetId)
    const moved = await tx.update(screenings).set({ movieId: targetId, updatedAt: new Date() })
      .where(eq(screenings.movieId, sourceId)).returning({ id: screenings.id })
    const fill: Partial<AdminFilm> = {}
    for (const f of ['originalTitle', 'director', 'country', 'durationMinutes', 'synopsis', 'posterUrl', 'genres'] as const) {
      const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0)
      if (empty(target[f]) && !empty(source[f])) Object.assign(fill, { [f]: source[f] })
    }
    if (Object.keys(fill).length) {
      const [after] = await tx.update(movies).set({ ...fill, updatedAt: new Date() }).where(eq(movies.id, targetId)).returning()
      await recordMovieChanges(target, after, 'merge', undefined, tx)
    }
    await tx.delete(movies).where(eq(movies.id, sourceId))
    return { moved: moved.length, filled: Object.keys(fill).length, target: target.title }
  })
}

/** Screening count + title per film (for duplicate cards). Missing ids = deleted films. */
export async function getFilmSummaries(ids: number[]) {
  if (!ids.length) return new Map<number, { title: string; screenings: number }>()
  const rows = await db
    .select({ id: movies.id, title: movies.title, screenings: sql<number>`(select count(*)::int from ${screenings} where ${screenings.movieId} = ${movies.id})` })
    .from(movies).where(inArray(movies.id, ids))
  return new Map(rows.map((r) => [r.id, { title: r.title, screenings: r.screenings }]))
}

/** Films flagged "sin funciones" in a run, for the bulk delete panel. */
export async function getNoScreeningFilms(runId: number) {
  return db
    .select({ id: movies.id, title: movies.title, tmdbId: movies.tmdbId, manualEdit: movies.manualEdit, posterUrl: movies.posterUrl, createdAt: movies.createdAt })
    .from(enrichmentProposals).innerJoin(movies, eq(movies.id, enrichmentProposals.movieId))
    .where(and(eq(enrichmentProposals.runId, runId), eq(enrichmentProposals.issueCode, 'no_screenings')))
    .orderBy(asc(movies.title))
}

/** Deletes films, but only those that still have no screenings at all. */
export async function deleteFilmsWithoutScreenings(movieIds: number[]) {
  if (!movieIds.length) return 0
  const deleted = await db.delete(movies).where(and(
    inArray(movies.id, movieIds),
    sql`not exists (select 1 from ${screenings} where ${screenings.movieId} = ${movies.id})`,
  )).returning({ id: movies.id })
  return deleted.length
}

// ── Review helpers ─────────────────────────────────────────────────────────

export async function setProposalStatus(runId: number, ids: number[], status: 'accepted' | 'rejected' | 'pending') {
  if (!ids.length) return
  await db.update(enrichmentProposals).set({ status, decidedBy: 'user' })
    .where(and(eq(enrichmentProposals.runId, runId), inArray(enrichmentProposals.id, ids), inArray(enrichmentProposals.status, ['accepted', 'rejected', 'pending'])))
}

/** Bulk accept/reject every open proposal of a kind (optionally one field) in a run. */
export async function setProposalStatusWhere(runId: number, kind: 'fill' | 'conflict' | 'match', field: string | null, status: 'accepted' | 'rejected') {
  await db.update(enrichmentProposals).set({ status, decidedBy: 'user' }).where(and(
    eq(enrichmentProposals.runId, runId),
    eq(enrichmentProposals.kind, kind),
    field ? eq(enrichmentProposals.field, field) : undefined,
    inArray(enrichmentProposals.status, ['accepted', 'rejected', 'pending']),
  ))
}

export { fieldByColumn }

// ── Queries for the admin pages ────────────────────────────────────────────

export type ProposalKind = 'match' | 'fill' | 'conflict' | 'issue'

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
    .where(and(eq(enrichmentProposals.runId, runId), inArray(enrichmentProposals.kind, ['match', 'fill', 'conflict', 'issue'])))
    .groupBy(enrichmentProposals.kind, sql`2`, enrichmentProposals.status)
}

export async function getProposals(runId: number, kind: ProposalKind, key: string | null, limit: number, offset: number, onlyPending = false) {
  const where = and(
    eq(enrichmentProposals.runId, runId),
    eq(enrichmentProposals.kind, kind),
    onlyPending ? eq(enrichmentProposals.status, 'pending') : undefined,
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
    .set({ status, decidedBy: 'user', ...(message ? { message } : {}) })
    .where(eq(enrichmentProposals.id, proposalId))
}

export async function deleteRun(runId: number) {
  const run = await getRun(runId)
  if (run && (run.status === 'applied')) throw new Error('No se puede descartar una corrida aplicada: deshacela primero')
  await db.delete(enrichmentRuns).where(eq(enrichmentRuns.id, runId))
}
