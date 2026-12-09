#!/usr/bin/env bash
# Local gate before tagging / VPS deploy — mirrors vps-update.sh compile steps.
# Usage: ./scripts/deploy/preflight.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

export NODE_ENV=production
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=3072}"

echo "==> Preflight @ $ROOT ($(git rev-parse --short HEAD))"
echo "==> pnpm install"
pnpm install --frozen-lockfile --prod=false

echo "==> shared-types + prisma generate + type-check"
pnpm --filter @church-hub/shared-types build
pnpm --filter @church-hub/api exec prisma generate
pnpm type-check

echo "==> API build"
pnpm --filter @church-hub/api build

echo "==> Web build (next build — includes TS check)"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:4000}"
export NEXT_PUBLIC_APP_URL="${NEXT_PUBLIC_APP_URL:-http://localhost:3001}"
pnpm --filter @church-hub/web build

echo "OK: preflight passed — safe to tag and deploy per docs/deploy/PRODUCTION.md"