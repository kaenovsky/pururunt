// Source of truth for the DB schema. Migrations live in /drizzle and are
// generated from this file (`npm run db:generate`), applied with `npm run db:migrate`.
//
// Baseline (0000) mirrors the production schema as introspected on 2026-12-05;
// keep column lengths/constraints in sync with the real DB.

import {
  pgTable, serial, text, varchar, integer, numeric, date, time, boolean, timestamp, jsonb,
  unique, index, foreignKey,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

export const cinemas = pgTable('cinemas', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  address: text('address'),
  phone: varchar('phone', { length: 20 }),
  websiteUrl: varchar('website_url', { length: 500 }),
  active: boolean('active').default(true),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  unique('cinemas_name_key').on(t.name),
]);

export const rooms = pgTable('rooms', {
  id: serial('id').primaryKey(),
  cinemaId: integer('cinema_id'),
  number: varchar('number', { length: 10 }).notNull(),
  capacity: integer('capacity'),
  format: varchar('format', { length: 50 }),
  features: varchar('features', { length: 100 }).array(),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.cinemaId], foreignColumns: [cinemas.id], name: 'rooms_cinema_id_fkey' }).onDelete('cascade'),
  unique('rooms_cinema_id_number_key').on(t.cinemaId, t.number),
]);

export const movies = pgTable('movies', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  originalTitle: text('original_title'),
  durationMinutes: integer('duration_minutes'),
  rating: text('rating'),
  genres: varchar('genres', { length: 50 }).array(),
  synopsis: text('synopsis'),
  posterUrl: text('poster_url'),
  trailerUrl: text('trailer_url'),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  tmdbId: integer('tmdb_id'),
  voteAverage: numeric('vote_average', { precision: 3, scale: 1 }),
  director: text('director'),
  country: text('country'),
  manualEdit: boolean('manual_edit').default(false),
  isFeatured: boolean('is_featured').default(false),
  // ── Added in 0001 (TMDB enrichment) ──
  /** ISO 639-1 code from TMDB, e.g. "fr" */
  originalLanguage: varchar('original_language', { length: 10 }),
  releaseDate: date('release_date'),
  /** Last time the film was compared against TMDB (bulk run or manual autofill) */
  tmdbSyncedAt: timestamp('tmdb_synced_at', { withTimezone: true }),
  // ── Added in 0004 ──
  /** Festival, cycle or special screening: no TMDB/Letterboxd, skipped by TMDB runs and health filters */
  isEvent: boolean('is_event').notNull().default(false),
  // ── Added in 0005 ──
  /** A TV show screened as a film: tmdb_id is a TMDB TV id (/tv/{id}), no Letterboxd, skipped by TMDB runs */
  isSeries: boolean('is_series').notNull().default(false),
}, (t) => [
  unique('movies_title_unique').on(t.title),
]);

// NOTE: movie_id is nullable in the real DB. Deleting a movie CASCADES to its
// screenings — reassign them first when merging duplicates.
// room_id: a real room only where the source says so; otherwise the cinema's "General" room.
export const screenings = pgTable('screenings', {
  id: serial('id').primaryKey(),
  movieId: integer('movie_id'),
  roomId: integer('room_id'),
  date: date('date').notNull(), // YYYY-MM-DD string
  time: time('time').notNull(), // HH:MM:SS string
  projectionFormat: varchar('projection_format', { length: 50 }),
  language: varchar('language', { length: 20 }),
  price: numeric('price', { precision: 10, scale: 2 }),
  availableSeats: integer('available_seats'),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  index('idx_screenings_cinema_date').on(t.date, t.roomId).where(sql`(active = true)`),
  index('idx_screenings_date').on(t.date),
  index('idx_screenings_movie_id').on(t.movieId),
  index('idx_screenings_room_id').on(t.roomId),
  foreignKey({ columns: [t.movieId], foreignColumns: [movies.id], name: 'screenings_movie_id_fkey' }).onDelete('cascade'),
  foreignKey({ columns: [t.roomId], foreignColumns: [rooms.id], name: 'screenings_room_id_fkey' }).onDelete('cascade'),
  // 0006: the film is part of the key. Rooms are only known for some cinemas (Lorca);
  // the rest load everything into one "General" room, where films overlap.
  unique('unique_screening').on(t.roomId, t.date, t.time, t.movieId),
]);

/** Legacy table written by the n8n workflow. */
export const scrapingLogs = pgTable('scraping_logs', {
  id: serial('id').primaryKey(),
  cinemaId: integer('cinema_id'),
  scrapingDate: date('scraping_date').notNull(),
  screeningsCount: integer('screenings_count'),
  status: varchar('status', { length: 20 }).default('completed'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.cinemaId], foreignColumns: [cinemas.id], name: 'scraping_logs_cinema_id_fkey' }),
]);

// ── TMDB enrichment (0001) ─────────────────────────────────────────────────

/** A bulk comparison of films against TMDB. Never writes to `movies` until applied. */
export const enrichmentRuns = pgTable('enrichment_runs', {
  id: serial('id').primaryKey(),
  /** running → reviewing → applied → reverted | cancelled */
  status: varchar('status', { length: 20 }).notNull().default('running'),
  total: integer('total').notNull().default(0),
  processed: integer('processed').notNull().default(0),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  appliedAt: timestamp('applied_at', { withTimezone: true }),
});

/** One suggested change (or flagged issue) for one film in a run. */
export const enrichmentProposals = pgTable('enrichment_proposals', {
  id: serial('id').primaryKey(),
  runId: integer('run_id').notNull().references(() => enrichmentRuns.id, { onDelete: 'cascade' }),
  movieId: integer('movie_id').notNull().references(() => movies.id, { onDelete: 'cascade' }),
  /** fill (empty field) | conflict (would overwrite) | match (TMDB id change / not on TMDB) | issue (manual) | compared (marker) */
  kind: varchar('kind', { length: 20 }).notNull(),
  /** movies column for fill/conflict; null for issues */
  field: varchar('field', { length: 50 }),
  currentValue: jsonb('current_value'),
  proposedValue: jsonb('proposed_value'),
  /** e.g. no_tmdb_id, duplicate_tmdb_id, dirty_title, fragile_poster, not_spanish */
  issueCode: varchar('issue_code', { length: 50 }),
  message: text('message'),
  /** pending | accepted | rejected | applied */
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  /** Who set the status: rule | ai | user (added in 0002) */
  decidedBy: varchar('decided_by', { length: 10 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('idx_enrichment_proposals_run').on(t.runId),
  index('idx_enrichment_proposals_movie').on(t.movieId),
]);

/** Audit log of every change to a film's data, so runs/edits can be reverted. */
export const movieChanges = pgTable('movie_changes', {
  id: serial('id').primaryKey(),
  movieId: integer('movie_id').notNull().references(() => movies.id, { onDelete: 'cascade' }),
  runId: integer('run_id').references(() => enrichmentRuns.id, { onDelete: 'set null' }),
  field: varchar('field', { length: 50 }).notNull(),
  oldValue: jsonb('old_value'),
  newValue: jsonb('new_value'),
  /** tmdb_run | manual | merge | revert */
  source: varchar('source', { length: 20 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  revertedAt: timestamp('reverted_at', { withTimezone: true }),
}, (t) => [
  index('idx_movie_changes_movie').on(t.movieId),
  index('idx_movie_changes_run').on(t.runId),
]);

// ── Site settings (0003) ───────────────────────────────────────────────────

/** Small key/value switches editable from the admin (e.g. wrap_banner). */
export const siteSettings = pgTable('site_settings', {
  key: varchar('key', { length: 50 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ── Relations ──────────────────────────────────────────────────────────────

export const screeningsRelations = relations(screenings, ({ one }) => ({
  movie: one(movies, { fields: [screenings.movieId], references: [movies.id] }),
  room: one(rooms, { fields: [screenings.roomId], references: [rooms.id] }),
}));

export const roomsRelations = relations(rooms, ({ one }) => ({
  cinema: one(cinemas, { fields: [rooms.cinemaId], references: [cinemas.id] }),
}));
