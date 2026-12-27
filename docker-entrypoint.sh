#!/bin/sh
set -e

# Set data path (can be overridden by environment variable)
export DATA_PATH="${DATA_PATH:-/data}"

# Construct database URL from DATA_PATH if DATABASE_URL not explicitly set
export DATABASE_URL="${DATABASE_URL:-file:${DATA_PATH}/games.db}"

echo "Data path: ${DATA_PATH}"

# Stops the start (set -e) if a needed backup cannot be written
SNAPSHOT=$(node --no-warnings docker-snapshot.mjs)

echo "Running database migrations..."
# Use --config to specify the JS config file
if ! node node_modules/prisma/build/index.js migrate deploy --config prisma.config.js; then
  echo "ERROR: database migration failed; not starting." >&2
  if [ -n "$SNAPSHOT" ]; then
    echo "The database from before the migration is in: $SNAPSHOT" >&2
  fi
  exit 1
fi

# Target of the .next/cache link (see Dockerfile)
mkdir -p /tmp/next-cache || echo "WARNING: /tmp is not writable, resized images are not cached." >&2

echo "Starting custom server with Socket.IO..."
exec node dist/server.js
