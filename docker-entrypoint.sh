#!/bin/sh
set -e

STORAGE_PATH="${PERSISTENT_STORAGE_PATH:-${PERSISTENT_STORAGE:-${PERSISTENT_STORAGE_DIR:-/storage}}}"
if [ "$STORAGE_PATH" != "/" ]; then
  STORAGE_PATH="${STORAGE_PATH%/}"
fi

export PERSISTENT_STORAGE_PATH="$STORAGE_PATH"
export PERSISTENT_STORAGE="$STORAGE_PATH"
export PERSISTENT_STORAGE_DIR="$STORAGE_PATH"

echo "Using persistent storage directory: $PERSISTENT_STORAGE_PATH"

mkdir -p "$PERSISTENT_STORAGE_PATH"

if [ -z "$DATABASE_URL" ]; then
  export DATABASE_URL="file:$PERSISTENT_STORAGE_PATH/app.db"
  echo "DATABASE_URL automatically set to: $DATABASE_URL"
fi

if [ -z "$MEDIA_ROOT" ]; then
  export MEDIA_ROOT="$PERSISTENT_STORAGE_PATH/media"
  echo "MEDIA_ROOT automatically set to: $MEDIA_ROOT"
fi

mkdir -p "$MEDIA_ROOT"

NEW_DB=false
DB_FILE="$PERSISTENT_STORAGE_PATH/app.db"
if [ ! -f "$DB_FILE" ] || [ ! -s "$DB_FILE" ]; then
  NEW_DB=true
  echo "No database found or database is empty. A new database will be initialized."
fi

echo "Running Prisma migrations..."
pnpm prisma migrate deploy

if [ "$NEW_DB" = "true" ] && [ "$SEED_DATABASE" = "true" ]; then
  echo "New database detected and SEED_DATABASE is set to 'true'. Seeding data..."
  pnpm prisma db seed
fi

exec "$@"
