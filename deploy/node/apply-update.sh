#!/bin/sh
# Run locally on the node. The network updater has no Docker socket.
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
umask 077
mkdir -p backups
sequence=$(sed -n 's/^RELEASE_SEQUENCE=//p' release.env)
docker compose --env-file release.env exec -T updater node scripts/verify-update.mjs "$sequence" > release.next
test "$(wc -l < release.next)" -eq 6
grep '^NODE_DOMAIN=' release.env >> release.next
grep '^AUTH_OWNER_EMAIL=' release.env >> release.next
grep '^CAVALRY_SECRET_DIR=' release.env >> release.next
# Database major upgrades need a separate migration procedure.
old_db=$(sed -n 's/^POSTGRES_IMAGE=//p' release.env)
new_db=$(sed -n 's/^POSTGRES_IMAGE=//p' release.next)
test "$old_db" = "$new_db" || { echo "PostgreSQL image changes require a planned database upgrade." >&2; exit 1; }
docker compose --env-file release.env exec -T postgres pg_dump -U cavalry -d cavalry -Fc > "backups/postgres-$(date +%Y%m%d-%H%M%S).dump"
cp release.env release.previous
mv release.next release.env
if ! docker compose --env-file release.env up -d --remove-orphans --wait --wait-timeout 180 node updater proxy; then
  mv release.previous release.env
  docker compose --env-file release.env up -d --remove-orphans node updater proxy
  echo "Update failed; previous images restored. Database backup retained." >&2
  exit 1
fi
echo "Update applied. Customer volumes and previous release preserved."
