#!/usr/bin/env bash
# Full logical dump of the DB to backups/ (gitignored). Read-only on the server.
#   npm run db:backup
set -euo pipefail
cd "$(dirname "$0")/.."
DATABASE_URL="${DATABASE_URL:-$(grep '^DATABASE_URL=' .env | cut -d= -f2- | sed -E 's/^["'"'"']|["'"'"']$//g')}"
mkdir -p backups
out="backups/foquito-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$out"
echo "Backup → $out ($(du -h "$out" | cut -f1))"
echo "Restore: pg_restore --clean --if-exists --no-owner --dbname=<url> $out"
