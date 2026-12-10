#!/usr/bin/env bash
# Local copy of the DB to test against: restores the latest backups/*.dump into a
# throwaway postgres:19 container and applies pending migrations there.
#   npm run db:backup   # fresh dump from prod (read-only)
#   npm run db:local
#   DATABASE_URL=postgresql://postgres:local@localhost:5433/postgres npm run dev
# Stop it with: docker stop foquito-local
set -euo pipefail
cd "$(dirname "$0")/.."
URL=postgresql://postgres:local@localhost:5433/postgres
dump="${1:-$(ls -t backups/*.dump | head -1)}"

docker rm -f foquito-local >/dev/null 2>&1 || true
docker run -d --rm --name foquito-local -e POSTGRES_PASSWORD=local -p 5433:5432 postgres:19 >/dev/null
until docker exec foquito-local pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 1
pg_restore --no-owner --no-privileges --dbname="$URL" "$dump"
# The shell env wins over .env in drizzle.config.ts, so this never touches prod.
DATABASE_URL="$URL" npx drizzle-kit migrate
echo
echo "Local DB ready from $dump"
echo "Run: DATABASE_URL=$URL BLOB_READ_WRITE_TOKEN= npm run dev"
