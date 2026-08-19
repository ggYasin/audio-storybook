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

# Resolve and validate PostgreSQL before the intentionally destructive first-deploy reset.
export DATABASE_URL="$(node ./scripts/resolve-database-url.mjs)"
node ./scripts/postgres-preflight.mjs

BOOTSTRAP_MARKER="$PERSISTENT_STORAGE_PATH/.postgresql-greenfield-v1.complete"
if [ ! -f "$BOOTSTRAP_MARKER" ]; then
  case "$PERSISTENT_STORAGE_PATH" in
    ""|"/")
      echo "Refusing to reset an unsafe persistent storage path."
      exit 1
      ;;
  esac
  echo "First PostgreSQL deployment: clearing persistent application storage once."
  find "$PERSISTENT_STORAGE_PATH" -mindepth 1 -maxdepth 1 -exec rm -rf -- '{}' ';'
  touch "$BOOTSTRAP_MARKER"
  echo "One-time storage reset completed."
else
  echo "PostgreSQL storage bootstrap marker found; preserving existing media."
fi

if [ -z "$MEDIA_ROOT" ]; then
  export MEDIA_ROOT="$PERSISTENT_STORAGE_PATH/media"
  echo "MEDIA_ROOT automatically set to: $MEDIA_ROOT"
fi

mkdir -p "$MEDIA_ROOT"

if [ -z "$SESSION_SECRET" ]; then
  SESSION_SECRET_FILE="$PERSISTENT_STORAGE_PATH/.storybook-session-secret"
  if [ ! -f "$SESSION_SECRET_FILE" ]; then
    umask 077
    node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64url'))" > "$SESSION_SECRET_FILE"
    chmod 600 "$SESSION_SECRET_FILE"
    echo "Generated a persistent SESSION_SECRET."
  fi
  export SESSION_SECRET="$(tr -d '\r\n' < "$SESSION_SECRET_FILE")"
  if [ "${#SESSION_SECRET}" -lt 32 ]; then
    echo "Persisted SESSION_SECRET is invalid; provide a secret with at least 32 characters."
    exit 1
  fi
  echo "SESSION_SECRET loaded from persistent storage."
fi

if [ -z "$APP_USERNAME" ]; then
  export APP_USERNAME="parent"
fi

if [ -z "$APP_PASSWORD" ] && [ -z "$APP_PASSWORD_HASH" ]; then
  export APP_PASSWORD="parentpassword123"
  echo "APP_PASSWORD default set to: parentpassword123"
fi

echo "Container startup: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "Running PostgreSQL migrations..."
export CI=true
export PRISMA_HIDE_UPDATE_MESSAGE=1
export PRISMA_DISABLE_WARNINGS=1
pnpm prisma migrate deploy --schema=prisma/schema.prisma

if [ "${SEED_DATABASE:-true}" = "true" ]; then
  echo "Running database seed check..."
  pnpm db:seed
fi

exec "$@"
