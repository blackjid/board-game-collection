#!/bin/sh
# Runs a built image the way it is deployed: read-only root, uid 1000, a data
# volume, no BGG token. Once on an empty volume, once upgrading an old database.
# Usage: sh scripts/smoke-image.sh <image>    (SMOKE_PORT, default 3999)
set -eu

IMAGE=${1:?usage: smoke-image.sh <image>}
PORT=${SMOKE_PORT:-3999}
URL="http://127.0.0.1:$PORT"
NAME="smoke-$$"
AS_DEPLOYED="--read-only --tmpfs /tmp --user 1000"

# Writable by uid 1000 (a deployment does this with fsGroup)
WORK=$(mktemp -d)
mkdir "$WORK/new" "$WORK/old"
chmod 777 "$WORK/new" "$WORK/old"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "--- container log" >&2
    docker logs "$NAME" >&2 || true
  fi
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK" || true
  exit "$status"
}
trap cleanup EXIT

# A picture to resize
echo "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==" | base64 -d >"$WORK/smoke.png"
chmod 644 "$WORK/smoke.png"

fail() {
  echo "SMOKE FAILED: $*" >&2
  exit 1
}

start() { # <data dir>
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # shellcheck disable=SC2086 # options are meant to split
  docker run -d --name "$NAME" $AS_DEPLOYED -v "$1:/data" \
    -v "$WORK/smoke.png:/app/public/smoke.png:ro" -p "127.0.0.1:$PORT:3000" "$IMAGE" >/dev/null
}

wait_ready() {
  tries=0
  until curl -fs -m 10 "$URL/api/ready" >/dev/null 2>&1; do
    [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" = true ] || fail "the container exited"
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || fail "not ready in time"
    sleep 1
  done
}

stop_cleanly() {
  docker stop -t 30 "$NAME" >/dev/null
  code=$(docker inspect -f '{{.State.ExitCode}}' "$NAME")
  [ "$code" = 0 ] || fail "exit code $code after stop"
}

has_snapshot() { # <data dir>
  ls "$1"/games.db.pre-migration-*.bak >/dev/null 2>&1
}

echo "== Empty volume: start, serve, restart, stop"
start "$WORK/new"
wait_ready
code=$(curl -s -m 30 -o /dev/null -w '%{http_code}' "$URL/login")
[ "$code" = 200 ] || fail "/login answered $code"
# A resized image must reach the cache: the second answer comes from it
image="$URL/_next/image?url=%2Fsmoke.png&w=64&q=75"
curl -fs -m 30 -o /dev/null "$image" || fail "the image optimizer does not answer"
sleep 1
curl -fs -m 30 -o /dev/null -D - "$image" | grep -qi '^x-nextjs-cache: HIT' || fail "resized images are not cached"
docker restart -t 30 "$NAME" >/dev/null
wait_ready
stop_cleanly
if has_snapshot "$WORK/new"; then fail "snapshot taken with nothing to protect"; fi

echo "== Upgrade: a database with only the three oldest migrations"
# shellcheck disable=SC2086,SC2016 # options split; the script expands inside the container
docker run --rm $AS_DEPLOYED -v "$WORK/old:/data" --entrypoint sh "$IMAGE" -c '
  set -e
  mkdir -p /tmp/old/prisma/migrations
  cp prisma.config.js /tmp/old/
  cp prisma/schema.prisma /tmp/old/prisma/
  cp prisma/migrations/migration_lock.toml /tmp/old/prisma/migrations/
  ls -d prisma/migrations/*/ | head -n 3 | while read -r dir; do
    cp -r "${dir%/}" /tmp/old/prisma/migrations/
  done
  DATABASE_URL=file:/data/games.db node node_modules/prisma/build/index.js migrate deploy --config /tmp/old/prisma.config.js
'
start "$WORK/old"
wait_ready
has_snapshot "$WORK/old" || fail "no snapshot before migrating"
stop_cleanly

echo "Smoke test passed"
