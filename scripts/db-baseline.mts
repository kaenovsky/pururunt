// One-off: marks drizzle/0000_baseline.sql as already applied on a DB that
// predates migrations (production), so `npm run db:migrate` starts at 0001.
// Idempotent. Never runs the baseline SQL itself.
//
//   npm run db:baseline
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import pg from 'pg'

const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'))
const entry = journal.entries.find((e: { idx: number }) => e.idx === 0)
const sql = readFileSync(`drizzle/${entry.tag}.sql`, 'utf8')
const hash = createHash('sha256').update(sql).digest('hex')

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  // Sanity check: the baseline tables must already exist.
  const { rows } = await client.query(`SELECT to_regclass('public.movies') AS t`)
  if (!rows[0].t) throw new Error('movies table not found — this DB is empty; run db:migrate instead')

  await client.query('BEGIN')
  await client.query('CREATE SCHEMA IF NOT EXISTS drizzle')
  await client.query(`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
    id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`)
  const existing = await client.query('SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = $1', [hash])
  if (existing.rowCount) {
    console.log(`Baseline ${entry.tag} already marked as applied.`)
  } else {
    await client.query('INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)', [hash, entry.when])
    console.log(`Marked ${entry.tag} as applied.`)
  }
  await client.query('COMMIT')
} catch (e) {
  await client.query('ROLLBACK').catch(() => {})
  throw e
} finally {
  await client.end()
}
