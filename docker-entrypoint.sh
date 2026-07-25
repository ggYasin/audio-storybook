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

if [ "${RESET_STORAGE:-false}" = "true" ] || [ "${CLEAN_STORAGE:-false}" = "true" ]; then
  echo "RESET_STORAGE requested. Completely clearing persistent storage at: $PERSISTENT_STORAGE_PATH"
  rm -rf "$PERSISTENT_STORAGE_PATH"/* 2>/dev/null || true
fi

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

if [ -z "$SESSION_SECRET" ]; then
  export SESSION_SECRET="runflare-production-secret-key-32chars-minimum-length"
  echo "SESSION_SECRET automatically set."
fi

if [ -z "$APP_USERNAME" ]; then
  export APP_USERNAME="parent"
fi

if [ -z "$APP_PASSWORD" ] && [ -z "$APP_PASSWORD_HASH" ]; then
  export APP_PASSWORD="parentpassword123"
  echo "APP_PASSWORD default set to: parentpassword123"
fi

echo "Container startup: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Running Prisma migrations..."
export CI=true
export PRISMA_HIDE_UPDATE_MESSAGE=1
export PRISMA_DISABLE_WARNINGS=1
pnpm prisma migrate deploy --schema=prisma/schema.prisma

if [ "${SEED_DATABASE:-true}" = "true" ]; then
  echo "Running database seed check..."
  pnpm db:seed
fi

exec "$@"
