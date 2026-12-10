'use server'
import { requireAuth } from '@/lib/require-auth'
import { getCinemas } from '@/lib/db'
import { scrapeCosmos } from '@/lib/scraper/cosmos'
import { detectLorcaImageUrl, extractLorcaFromImage } from '@/lib/scraper/lorca'
import { parseCacodelphiaNewsletter } from '@/lib/scraper/cacodelphia'
import { validateWithLLM } from '@/lib/scraper/cacodelphia-validate'
import { normalizeNewsletterInput } from '@/lib/scraper/email-decode'
import { buildImportPlan, commitImportPlan } from '@/lib/scraper/import'
import type { ImportPlan, ImportDecisions, ImportResult } from '@/lib/scraper/import'
import type { ScrapedMovie } from '@/lib/scraper/types'
import { fetchTmdbDetails, type TmdbDetails } from '@/lib/scraper/tmdb'
import { db } from '@/lib/db'
import { movies } from '@/lib/schema'
import { and, eq, ne } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'

async function findCinema(nameMatch: string) {
  const cinemas = await getCinemas()
  const cinema = cinemas.find((c) => c.name.toLowerCase().includes(nameMatch.toLowerCase()))
  if (!cinema) throw new Error(`No se encontró un cine que matchee "${nameMatch}"`)
  return cinema
}

export async function runCosmosScraperAction(): Promise<ImportPlan> {
  await requireAuth()
  const cinema = await findCinema('cosmos')
  const scraped = await scrapeCosmos(cinema.websiteUrl)
  return buildImportPlan(cinema.id, scraped)
}

export async function detectLorcaImageAction(): Promise<string | null> {
  await requireAuth()
  const cinema = await findCinema('lorca')
  return detectLorcaImageUrl(cinema.websiteUrl)
}

export async function runLorcaScraperAction(imageUrl: string): Promise<ImportPlan> {
  await requireAuth()
  const cinema = await findCinema('lorca')
  const scraped = await extractLorcaFromImage(imageUrl)
  return buildImportPlan(cinema.id, scraped)
}

// Split into three stages (parse / validate / build plan) instead of one action so the
// admin UI can show what's actually happening — a single opaque await hid the LLM
// validation call behind the same spinner as the (near-instant) regex parse.
export async function parseCacodelphiaAction(
  html: string,
  periodText: string
): Promise<{ scraped: ScrapedMovie[]; normalizedHtml: string }> {
  await requireAuth()
  const normalizedHtml = normalizeNewsletterInput(html)
  const scraped = parseCacodelphiaNewsletter(normalizedHtml, periodText)
  return { scraped, normalizedHtml }
}

export async function validateCacodelphiaAction(
  scraped: ScrapedMovie[],
  normalizedHtml: string
): Promise<{ movies: ScrapedMovie[]; notes: Record<string, string> }> {
  await requireAuth()
  return validateWithLLM(scraped, normalizedHtml)
}

export async function buildCacodelphiaPlanAction(movies: ScrapedMovie[]): Promise<ImportPlan> {
  await requireAuth()
  const cinema = await findCinema('caco')
  return buildImportPlan(cinema.id, movies)
}

export async function confirmImportAction(plan: ImportPlan, decisions: ImportDecisions): Promise<ImportResult> {
  await requireAuth()
  const result = await commitImportPlan(plan, decisions)

  revalidatePath('/admin/scrapers')
  revalidatePath('/admin/screenings')
  revalidatePath('/admin/films')
  revalidatePath('/')

  return result
}

export interface TmdbLookup {
  details: TmdbDetails | null
  existing: { id: number; title: string; posterUrl: string | null } | null
}

// For a TMDB ID typed in by hand (import preview, film edit form): fetches its details
// and whether another movie in the DB already has it. In the import preview the automatic
// duplicate check ran when the plan was built, so it never saw this ID. `excludeMovieId`
// keeps the film being edited from matching itself. `series` reads the id as a TMDB TV id.
export async function lookupTmdbAction(tmdbId: number, excludeMovieId?: number, series = false): Promise<TmdbLookup> {
  await requireAuth()
  const [details, [existing]] = await Promise.all([
    fetchTmdbDetails(tmdbId, series),
    db.select({ id: movies.id, title: movies.title, posterUrl: movies.posterUrl })
      .from(movies)
      .where(and(
        eq(movies.tmdbId, tmdbId),
        eq(movies.isSeries, series),
        excludeMovieId != null ? ne(movies.id, excludeMovieId) : undefined,
      ))
      .limit(1),
  ])
  return { details, existing: existing ?? null }
}
