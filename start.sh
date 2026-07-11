#!/bin/sh
set -e

exec ./docker-entrypoint.sh pnpm start
