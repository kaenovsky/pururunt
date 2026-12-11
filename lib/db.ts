import 'server-only';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { movies, screenings, rooms, cinemas } from './schema';
import { eq, and, gte, lt, asc, desc, or, sql, ilike, count, isNotNull, ne, inArray } from 'drizzle-orm';
import { cache } from 'react';
import { normalizeSearch, ACCENTED, UNACCENTED } from './search';
import type { Screening, Movie, Cinema, Room, ArchivedMovie, ArchiveMonth, FilmFacts } from './types';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

export const db = drizzle(pool);

/** Today in Argentina. The DB runs on UTC, where CURRENT_DATE rolls over at 21:00 ART. */
export const AR_TODAY = sql`(now() at time zone 'America/Argentina/Buenos_Aires')::date`;

const screeningColumns = {
  id: screenings.id,
  movie_id: movies.id,
  title: movies.title,
  poster: movies.posterUrl,
  overview: movies.synopsis,
  rating: movies.rating,
  duration: movies.durationMinutes,
  vote_average: movies.voteAverage,
  tmdb_id: movies.tmdbId,
  cinema: cinemas.name,
  cinema_id: cinemas.id,
  room: rooms.number,
  room_id: rooms.id,
  date: screenings.date,
  time: sql<string>`to_char(${screenings.time}, 'HH24:MI')`,
  format: screenings.projectionFormat,
  director: movies.director,
  country: movies.country,
  is_event: movies.isEvent,
  is_series: movies.isSeries,
};

const movieColumns = {
  id: movies.id,
  title: movies.title,
  poster: movies.posterUrl,
  overview: movies.synopsis,
  rating: movies.rating,
  duration: movies.durationMinutes,
  vote_average: movies.voteAverage,
  tmdb_id: movies.tmdbId,
  director: movies.director,
  country: movies.country,
  isFeatured: movies.isFeatured,
  manualEdit: movies.manualEdit,
  is_event: movies.isEvent,
  is_series: movies.isSeries,
};

const cinemaColumns = {
  id: cinemas.id,
  name: cinemas.name,
  address: cinemas.address,
  websiteUrl: cinemas.websiteUrl,
  active: cinemas.active,
};

const roomColumns = {
  id: rooms.id,
  cinemaId: rooms.cinemaId,
  number: rooms.number,
};



export interface ScreeningFilters {
  cinema?: string;
  cinemaId?: number;
  movieId?: number;
  date?: string;        // YYYY-MM-DD; omit to default to upcoming (≥ today)
  includePast?: boolean; // skip the today lower bound
  pastOnly?: boolean;    // only screenings before today
  /** Matches the film title or the cinema name */
  search?: string;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

function screeningWhere(filters?: ScreeningFilters) {
  const dateCond = filters?.date
    ? eq(screenings.date, filters.date)
    : filters?.pastOnly
      ? lt(screenings.date, AR_TODAY)
      : filters?.includePast
        ? undefined
        : gte(screenings.date, AR_TODAY);
  const search = filters?.search?.trim();

  return and(
    dateCond,
    filters?.cinemaId ? eq(cinemas.id, filters.cinemaId) : undefined,
    filters?.cinema   ? ilike(cinemas.name, `%${filters.cinema}%`) : undefined,
    filters?.movieId  ? eq(screenings.movieId, filters.movieId) : undefined,
    search ? or(ilike(movies.title, `%${search}%`), ilike(cinemas.name, `%${search}%`)) : undefined,
  );
}

export async function getScreenings(filters?: ScreeningFilters): Promise<Screening[]> {
  const dir = filters?.order === 'desc' ? desc : asc;
  const q = db
    .select(screeningColumns)
    .from(screenings)
    .innerJoin(movies, eq(screenings.movieId, movies.id))
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .innerJoin(cinemas, eq(rooms.cinemaId, cinemas.id))
    .where(screeningWhere(filters))
    .orderBy(dir(screenings.date), dir(screenings.time), asc(cinemas.name));

  if (filters?.limit !== undefined) {
    return q.limit(filters.limit).offset(filters.offset ?? 0);
  }
  return q;
}

/** Per film: its first screening ever and release year, for the cartelera badges. */
export async function getFilmFacts(movieIds: number[]): Promise<Record<number, FilmFacts>> {
  if (movieIds.length === 0) return {};
  const rows = await db
    .select({
      id: movies.id,
      firstDate: sql<string>`min(${screenings.date})::text`,
      year: sql<number | null>`extract(year from ${movies.releaseDate})::int`,
      featured: movies.isFeatured,
    })
    .from(movies)
    .innerJoin(screenings, eq(screenings.movieId, movies.id))
    .where(inArray(movies.id, movieIds))
    .groupBy(movies.id);
  return Object.fromEntries(rows.map((r) => [r.id, { firstDate: r.firstDate, year: r.year, featured: !!r.featured }]));
}

export async function getScreeningsCount(filters?: Omit<ScreeningFilters, 'limit' | 'offset' | 'order'>): Promise<number> {
  const result = await db
    .select({ value: count() })
    .from(screenings)
    .innerJoin(movies, eq(screenings.movieId, movies.id))
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .innerJoin(cinemas, eq(rooms.cinemaId, cinemas.id))
    .where(screeningWhere(filters));
  return result[0].value;
}

export const getScreeningById = cache(async (id: string | number): Promise<Screening | null> => {
  const result = await db
    .select(screeningColumns)
    .from(screenings)
    .innerJoin(movies, eq(screenings.movieId, movies.id))
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .innerJoin(cinemas, eq(rooms.cinemaId, cinemas.id))
    .where(eq(screenings.id, Number(id)))
    .limit(1);
  return result[0] ?? null;
});



export interface MovieFilters {
  featured?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function getMovies(filters?: MovieFilters): Promise<Movie[]> {
  const q = db
    .select(movieColumns)
    .from(movies)
    .where(and(
      filters?.featured !== undefined ? eq(movies.isFeatured, filters.featured) : undefined,
      filters?.search ? ilike(movies.title, `%${filters.search}%`) : undefined,
    ))
    .orderBy(asc(movies.title));

  if (filters?.limit !== undefined) {
    return q.limit(filters.limit).offset(filters.offset ?? 0);
  }
  return q;
}

export async function getMoviesCount(filters?: Pick<MovieFilters, 'featured' | 'search'>): Promise<number> {
  const result = await db
    .select({ value: count() })
    .from(movies)
    .where(and(
      filters?.featured !== undefined ? eq(movies.isFeatured, filters.featured) : undefined,
      filters?.search ? ilike(movies.title, `%${filters.search}%`) : undefined,
    ));
  return result[0].value;
}

export const getMovieById = cache(async (id: string | number): Promise<Movie | null> => {
  const result = await db
    .select(movieColumns)
    .from(movies)
    .where(eq(movies.id, Number(id)))
    .limit(1);
  return result[0] ?? null;
});




export async function getCinemas(): Promise<Cinema[]> {
  return db
    .select(cinemaColumns)
    .from(cinemas)
    .where(eq(cinemas.active, true))
    .orderBy(asc(cinemas.name));
}

export const getCinemaById = cache(async (id: string | number): Promise<Cinema | null> => {
  const result = await db
    .select(cinemaColumns)
    .from(cinemas)
    .where(eq(cinemas.id, Number(id)))
    .limit(1);
  return result[0] ?? null;
});



export async function getRoomsByCinema(cinemaId: string | number): Promise<Room[]> {
  return db
    .select(roomColumns)
    .from(rooms)
    .where(eq(rooms.cinemaId, Number(cinemaId)))
    .orderBy(asc(rooms.number));
}



export interface ArchivedMoviesFilters {
  /** Only films whose first screening falls in this month ("YYYY-MM") */
  month?: string;
  /** Only films whose title, original title or director contain every word (accent insensitive) */
  q?: string;
  limit?: number;
  offset?: number;
}

// Films in the archive: with a poster, and not events (festivals, cycles, sessions).
const archiveWhere = and(isNotNull(movies.posterUrl), ne(movies.posterUrl, ''), eq(movies.isEvent, false));
const firstScreening = sql<string>`min(${screenings.date})`;

// Every movie that ever had a screening (past or future) — grouped by the month of its
// first screening on the /films archive page. Unlike getMovies(), this intentionally
// doesn't filter by date: it's a historical record, not the live cartelera.
// Ordered by first screening, then id: many films share a first date, and without the
// tiebreaker LIMIT/OFFSET pages repeat some films and skip others.
export async function getArchivedMovies({ month, q, limit, offset }: ArchivedMoviesFilters = {}): Promise<ArchivedMovie[]> {
  const words = q ? normalizeSearch(q).split(' ').filter(Boolean) : [];
  const searchable = sql`translate(lower(concat_ws(' ', ${movies.title}, ${movies.originalTitle}, ${movies.director})), ${ACCENTED}, ${UNACCENTED})`;
  const query = db
    .select({
      ...movieColumns,
      firstScreeningDate: firstScreening,
      cinemas: sql<string[]>`array_agg(distinct ${cinemas.name} order by ${cinemas.name})`,
    })
    .from(movies)
    .innerJoin(screenings, eq(screenings.movieId, movies.id))
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .innerJoin(cinemas, eq(rooms.cinemaId, cinemas.id))
    .where(and(archiveWhere, ...words.map((w) => sql`${searchable} like ${'%' + w.replace(/[\\%_]/g, '\\$&') + '%'}`)))
    .groupBy(movies.id)
    .orderBy(sql`min(${screenings.date}) desc`, desc(movies.id))
    .$dynamic();
  if (month) query.having(sql`to_char(min(${screenings.date}), 'YYYY-MM') = ${month}`);
  if (limit !== undefined) query.limit(limit);
  if (offset !== undefined) query.offset(offset);
  return query;
}

// Months of the archive (by each film's first screening), most recent first, with how many films each has.
export async function getArchiveMonths(): Promise<ArchiveMonth[]> {
  const first = db
    .select({ first: firstScreening.as('first') })
    .from(movies)
    .innerJoin(screenings, eq(screenings.movieId, movies.id))
    .innerJoin(rooms, eq(screenings.roomId, rooms.id))
    .where(archiveWhere)
    .groupBy(movies.id)
    .as('f');
  const month = sql<string>`to_char(${first.first}, 'YYYY-MM')`;
  return db
    .select({ month, count: sql<number>`count(*)::int` })
    .from(first)
    .groupBy(month)
    .orderBy(desc(month));
}
