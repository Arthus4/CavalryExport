#!/bin/sh
# Persistent secrets are encrypted. Cleartext exists only in host tmpfs.
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
umask 077
image=$(sed -n 's/^NODE_IMAGE=//p' release.env)
runtime=/dev/shm/cavalry-node-secrets
test -d /dev/shm
test "$(stat -f -c %T /dev/shm)" = tmpfs
mkdir -p "$runtime"
chmod 700 "$runtime"
docker run --rm --user 0:0 --read-only --network none \
  -v "$PWD/secrets:/vault:ro" -v "$runtime:/runtime" \
  "$image" node scripts/prepare-secrets.mjs
docker compose --env-file release.env up -d
