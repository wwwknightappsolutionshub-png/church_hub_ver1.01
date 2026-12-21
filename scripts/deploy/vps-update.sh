#!/usr/bin/env bash
# Production deploy on VPS — PM2 + native Postgres/Redis (no Docker).
#
# Usage:
#   cd /www/wwwroot/church-hub.wazconnect.com
#   ./scripts/deploy/vps-update.sh
#
# Production policy: docs/deploy/PRODUCTION.md (main + release tags via vps-deploy-release.sh)
#
# Long Next build (typecheck): run under tmux/screen or:
#   nohup ./scripts/deploy/vps-deploy-release.sh church_hub_ver1.12 > logs/deploy.log 2>&1 &
#   tail -f logs/deploy.log
#
# Web lifecycle (automatic):
#   - Stops church-hub-web before Next build (safe — avoids stale standalone)
#   - After build, always delete+start church-hub-web (reload skips stopped apps)
#   - Exits non-zero if web health check fails (no silent 502)
#
# Options (env):
#   CHURCHHUB_ROOT   — repo path (default: pwd)
#   GIT_BRANCH       — branch to deploy (default: main; emergency only if not using a tag)
#   GIT_TAG          — informational; set by vps-deploy-release.sh after checkout
#   SKIP_GIT=1       — skip git fetch/pull/checkout (used by vps-deploy-release.sh)
#   FORCE_GIT_RESET=1 — git reset --hard origin/$GIT_BRANCH
#   FORCE_REBUILD=1  — always compile API + web (overrides auto plan)
#   DEPLOY_SKIP_BUILD=1 — same as auto when HEAD matches logs/.last-deploy-sha (explicit)
#   BUILD_API_ONLY=1 — force API compile only (overrides auto path detection)
#   BUILD_WEB_ONLY=1 — force web compile only (overrides auto path detection)
#
# Auto build plan (default when overrides are unset):
#   - HEAD == logs/.last-deploy-sha and artifacts exist → skip both compiles
#   - Else git diff since .last-deploy-sha → API only, web only, both, or neither (docs-only)

set -euo pipefail

export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

ROOT="${CHURCHHUB_ROOT:-$(pwd)}"
cd "$ROOT"
GIT_BRANCH="${GIT_BRANCH:-main}"
ECOSYSTEM="$ROOT/infra/pm2/ecosystem.config.cjs"
WEB_PORT="${WEB_PORT:-3003}"

pm2_app_status() {
  local name="$1"
  pm2 jlist 2>/dev/null | node -e "
    const apps = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const app = apps.find((a) => a.name === process.argv[1]);
    console.log(app?.pm2_env?.status ?? 'missing');
  " "$name"
}

wait_pm2_online() {
  local name="$1" max="${2:-45}" i status
  for i in $(seq 1 "$max"); do
    status="$(pm2_app_status "$name")"
    if [[ "$status" == "online" ]]; then
      return 0
    fi
    sleep 1
  done
  echo "pm2 $name -> still '$status' after ${max}s" >&2
  return 1
}

start_church_hub_api() {
  if [[ "$(pm2_app_status church-hub-api)" == "online" ]]; then
    echo "==> PM2 reload API"
    pm2 reload "$ECOSYSTEM" --only church-hub-api --update-env
  elif pm2 describe church-hub-api >/dev/null 2>&1; then
    echo "==> PM2 start API (was stopped/errored)"
    pm2 start "$ECOSYSTEM" --only church-hub-api --update-env
  else
    echo "==> PM2 start API (first run)"
    pm2 start "$ECOSYSTEM" --only church-hub-api --update-env
  fi
  if ! wait_pm2_online church-hub-api 45; then
    deploy_failed "church-hub-api did not reach online status" api
  fi
}

wait_http_ok() {
  local url="$1" label="$2" max="${3:-30}" i code
  for i in $(seq 1 "$max"); do
    code=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 2 --max-time 8 "$url" 2>/dev/null || true)
    code=${code:-000}
    if [[ "$code" =~ ^(200|204|301|302|307|308)$ ]]; then
      echo "$label -> $code"
      return 0
    fi
    sleep 2
  done
  echo "$label -> failed (no 2xx/3xx after $((max * 2))s, last=$code)" >&2
  return 1
}

rotate_pm2_logs() {
  local f
  for f in church-hub-api-error church-hub-api-out church-hub-web-error church-hub-web-out; do
    : >"$ROOT/logs/${f}.log" 2>/dev/null || true
  done
}

deploy_failed() {
  local msg="$1"
  local focus="${2:-all}"
  echo "ERROR: $msg" >&2
  pm2 list 2>/dev/null | grep -E 'church-hub-(api|web)' || true
  if [[ "$focus" == "api" || "$focus" == "all" ]]; then
    if pm2 describe church-hub-api >/dev/null 2>&1; then
      echo "==> church-hub-api logs (current process only)" >&2
      pm2 logs church-hub-api --lines 25 --nostream 2>/dev/null || true
    fi
  fi
  if [[ "$focus" == "web" || "$focus" == "all" ]]; then
    if pm2 describe church-hub-web >/dev/null 2>&1; then
      echo "==> church-hub-web logs (current process only)" >&2
      pm2 logs church-hub-web --lines 25 --nostream 2>/dev/null || true
    fi
  fi
  if [[ -f "${STANDALONE:-}/apps/web/server.js" ]]; then
    echo "standalone server.js: present" >&2
  else
    echo "standalone server.js: MISSING" >&2
  fi
  exit 1
}

if [[ ! -f .env ]]; then
  echo "ERROR: .env missing. Copy .env.pm2.example → .env" >&2
  exit 1
fi

mkdir -p logs

if [[ "${SKIP_GIT:-0}" != "1" ]]; then
  echo "==> Git: fetch + deploy $GIT_BRANCH"
  git fetch origin
  if [[ "${FORCE_GIT_RESET:-0}" == "1" ]]; then
    git reset --hard "origin/$GIT_BRANCH"
  else
    git pull --ff-only origin "$GIT_BRANCH"
  fi
fi

# Load KEY=VALUE from .env without `source` (passwords may contain | * $ ` etc.).
load_dotenv() {
  local file="$1" line key val
  [[ -f "$file" ]] || {
    echo "ERROR: $file missing" >&2
    return 1
  }
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*export[[:space:]]+ ]] && line="${line#*export }"
    [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]] || continue
    key="${line%%=*}"
    val="${line#*=}"
    if [[ "$val" =~ ^\"(.*)\"$ ]]; then
      val="${BASH_REMATCH[1]}"
      val="${val//\\\"/\"}"
    elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
      val="${BASH_REMATCH[1]}"
    fi
    printf -v "$key" '%s' "$val"
    export "$key"
  done <"$file"
}

if ! load_dotenv .env; then
  echo "ERROR: failed to load .env" >&2
  exit 1
fi

export GIT_COMMIT="$(git rev-parse --short HEAD)"
export BUILD_SHA="$GIT_COMMIT"

export SERVER_API_URL="${SERVER_API_URL:-http://127.0.0.1:4000}"
export REDIS_HOST="${REDIS_HOST:-127.0.0.1}"
export REDIS_PORT="${REDIS_PORT:-6379}"
export API_PORT="${API_PORT:-4000}"

echo "==> Church Hub PM2 deploy @ $ROOT"
if [[ -n "${GIT_TAG:-}" ]]; then
  echo "==> Release tag $GIT_TAG"
fi
echo "==> Commit $GIT_COMMIT"
corepack enable 2>/dev/null || true
corepack prepare pnpm@9.14.2 --activate 2>/dev/null || true

echo "==> pnpm install"
pnpm install --frozen-lockfile --prod=false

WEB="$ROOT/apps/web"
STANDALONE="$WEB/.next/standalone"
LAST_SHA_FILE="$ROOT/logs/.last-deploy-sha"
FULL_SHA="$(git rev-parse HEAD)"
API_DIST="$ROOT/apps/api/dist/src/main.js"

run_build() {
  if command -v setsid >/dev/null 2>&1; then
    setsid "$@"
  else
    trap '' HUP
    "$@"
  fi
}

artifacts_present() {
  [[ -f "$API_DIST" && -f "$STANDALONE/apps/web/server.js" ]]
}

last_deploy_sha() {
  if [[ -f "$LAST_SHA_FILE" ]]; then
    tr -d '[:space:]' <"$LAST_SHA_FILE"
  fi
}

# Returns 0 and sets NEED_* via globals; prints human-readable BUILD_PLAN_REASON.
resolve_auto_build_plan() {
  BUILD_PLAN_REASON=""
  NEED_API_BUILD=1
  NEED_WEB_BUILD=1

  local last_sha
  last_sha="$(last_deploy_sha)"

  if [[ "${FORCE_REBUILD:-0}" == "1" ]]; then
    BUILD_PLAN_REASON="FORCE_REBUILD=1"
    return 0
  fi
  if [[ "${BUILD_API_ONLY:-0}" == "1" ]]; then
    NEED_WEB_BUILD=0
    BUILD_PLAN_REASON="BUILD_API_ONLY=1 (manual)"
    return 0
  fi
  if [[ "${BUILD_WEB_ONLY:-0}" == "1" ]]; then
    NEED_API_BUILD=0
    BUILD_PLAN_REASON="BUILD_WEB_ONLY=1 (manual)"
    return 0
  fi

  if [[ -n "$last_sha" && "$last_sha" == "$FULL_SHA" ]]; then
    if artifacts_present; then
      NEED_API_BUILD=0
      NEED_WEB_BUILD=0
      BUILD_PLAN_REASON="commit unchanged ($GIT_COMMIT); reusing artifacts"
      if [[ "${DEPLOY_SKIP_BUILD:-0}" == "1" ]]; then
        BUILD_PLAN_REASON="DEPLOY_SKIP_BUILD + $BUILD_PLAN_REASON"
      fi
      return 0
    fi
    BUILD_PLAN_REASON="commit unchanged but artifacts missing — full compile"
    return 0
  fi

  if [[ "${DEPLOY_SKIP_BUILD:-0}" == "1" ]]; then
    echo "WARN: DEPLOY_SKIP_BUILD=1 but HEAD differs from logs/.last-deploy-sha — ignoring skip" >&2
  fi

  if [[ -z "$last_sha" ]] || ! git cat-file -e "${last_sha}^{commit}" 2>/dev/null; then
    BUILD_PLAN_REASON="no prior deploy SHA (or invalid) — full compile"
    return 0
  fi

  local files want_api=0 want_web=0 want_both=0 saw_runtime=0
  files="$(git diff --name-only "$last_sha" "$FULL_SHA" 2>/dev/null || true)"
  if [[ -z "$files" ]]; then
    if artifacts_present; then
      NEED_API_BUILD=0
      NEED_WEB_BUILD=0
      BUILD_PLAN_REASON="empty diff since last deploy; reusing artifacts"
      return 0
    fi
    BUILD_PLAN_REASON="empty diff but artifacts missing — full compile"
    return 0
  fi

  while IFS= read -r path; do
    [[ -z "$path" ]] && continue
    case "$path" in
      packages/shared-types/*|pnpm-lock.yaml|package.json|pnpm-workspace.yaml)
        want_both=1
        saw_runtime=1
        ;;
      apps/api/*)
        want_api=1
        saw_runtime=1
        ;;
      apps/web/*)
        want_web=1
        saw_runtime=1
        ;;
      *)
        ;;
    esac
  done <<<"$files"

  if [[ "$want_both" == "1" ]]; then
    NEED_API_BUILD=1
    NEED_WEB_BUILD=1
    BUILD_PLAN_REASON="auto: shared-types, lockfile, or workspace roots changed"
    return 0
  fi

  if [[ "$saw_runtime" == "0" ]]; then
    NEED_API_BUILD=0
    NEED_WEB_BUILD=0
    BUILD_PLAN_REASON="auto: no apps/api or apps/web changes since ${last_sha:0:7}"
    return 0
  fi

  NEED_API_BUILD=0
  NEED_WEB_BUILD=0
  [[ "$want_api" == "1" ]] && NEED_API_BUILD=1
  [[ "$want_web" == "1" ]] && NEED_WEB_BUILD=1

  if [[ "$NEED_API_BUILD" == "1" && "$NEED_WEB_BUILD" == "1" ]]; then
    BUILD_PLAN_REASON="auto: API and web paths changed since ${last_sha:0:7}"
  elif [[ "$NEED_API_BUILD" == "1" ]]; then
    BUILD_PLAN_REASON="auto: API-only paths since ${last_sha:0:7}"
  elif [[ "$NEED_WEB_BUILD" == "1" ]]; then
    BUILD_PLAN_REASON="auto: web-only paths since ${last_sha:0:7}"
  else
    BUILD_PLAN_REASON="auto: no compile targets (unexpected)"
  fi
}

resolve_auto_build_plan

if [[ "$NEED_API_BUILD" == "0" && ! -f "$API_DIST" ]]; then
  echo "WARN: build plan skipped API but $API_DIST missing — enabling API compile" >&2
  NEED_API_BUILD=1
fi
if [[ "$NEED_WEB_BUILD" == "0" && ! -f "$STANDALONE/apps/web/server.js" ]]; then
  echo "WARN: build plan skipped web but standalone missing — enabling web compile" >&2
  NEED_WEB_BUILD=1
fi

echo "==> Build plan: compile API=$NEED_API_BUILD web=$NEED_WEB_BUILD — $BUILD_PLAN_REASON"
if [[ "$NEED_API_BUILD" == "1" || "$NEED_WEB_BUILD" == "1" ]]; then
  echo "==> Changed files (sample since $(last_deploy_sha | cut -c1-7 2>/dev/null || echo '?')):"
  last_sha="$(last_deploy_sha)"
  if [[ -n "$last_sha" ]] && git cat-file -e "${last_sha}^{commit}" 2>/dev/null; then
    git diff --name-only "$last_sha" "$FULL_SHA" 2>/dev/null | head -n 24 || true
  fi
fi

export NODE_ENV=production
export NODE_OPTIONS="--max-old-space-size=3072"

if [[ "$NEED_API_BUILD" == "1" ]]; then
  echo "==> Free RAM for API build (stop web+api; API restarts before web compile)"
  free -h || true
  if pm2 describe church-hub-web >/dev/null 2>&1; then
    pm2 stop church-hub-web 2>/dev/null || true
  fi
  if pm2 describe church-hub-api >/dev/null 2>&1; then
    pm2 stop church-hub-api 2>/dev/null || true
  fi
  free -h || true

  echo "==> Build shared-types + API"
  run_build pnpm --filter @church-hub/shared-types build
  run_build pnpm --filter @church-hub/api exec prisma generate
  run_build pnpm --filter @church-hub/api build

  export CHURCHHUB_ROOT="$ROOT"
  echo "==> Start API before web build (keeps /api up during long Next compile)"
  start_church_hub_api
elif [[ "$NEED_WEB_BUILD" == "1" && "$NEED_API_BUILD" == "0" ]]; then
  export CHURCHHUB_ROOT="$ROOT"
  echo "==> Web-only compile: reload API without Nest build"
  start_church_hub_api
fi

if [[ "$NEED_WEB_BUILD" == "1" ]]; then
  if [[ "$NEED_API_BUILD" == "0" ]]; then
    if pm2 describe church-hub-web >/dev/null 2>&1; then
      pm2 stop church-hub-web 2>/dev/null || true
    fi
  fi
  echo "==> Build web (NEXT_PUBLIC_* from .env)"
  export NODE_OPTIONS="--max-old-space-size=3072"
  run_build pnpm --filter @church-hub/web build
fi

if [[ ! -f "$STANDALONE/apps/web/server.js" ]]; then
  echo "ERROR: standalone server missing at $STANDALONE/apps/web/server.js" >&2
  exit 1
fi
if [[ "$NEED_WEB_BUILD" == "1" ]]; then
  mkdir -p "$STANDALONE/apps/web/.next"
  rsync -a "$WEB/.next/static/" "$STANDALONE/apps/web/.next/static/"
  rsync -a "$WEB/public/" "$STANDALONE/apps/web/public/"

  if ! (cd "$STANDALONE" && node -e "require('sharp')" 2>/dev/null); then
    echo "==> Installing sharp into standalone bundle"
    (cd "$STANDALONE" && npm install sharp@0.33.5 --omit=dev --no-package-lock --no-save) || {
      echo "ERROR: sharp install failed — OG image routes will crash web" >&2
      exit 1
    }
  fi
  if ! (cd "$STANDALONE" && node -e "require('sharp')" 2>/dev/null); then
    deploy_failed "sharp missing in standalone after install — aborting deploy" web
  fi
  LOGIN_CHUNK_FILE=$(find "$STANDALONE/apps/web/.next/static/chunks/app/shortpush" -name 'page-*.js' 2>/dev/null | head -1 || true)
  if [[ -z "$LOGIN_CHUNK_FILE" ]]; then
    echo "WARN: sign-in page chunk missing under standalone .next/static" >&2
  else
    echo "Sign-in chunk present: $(basename "$LOGIN_CHUNK_FILE")"
  fi
fi

echo "==> Database migrations"
cd apps/api
if ! npx prisma migrate deploy; then
  echo "WARN: prisma migrate deploy failed — check DATABASE_URL and permissions." >&2
fi
if ! pnpm exec ts-node --transpile-only scripts/ensure-church-hub-roles.ts; then
  echo "WARN: ensure-church-hub-roles failed — WSF role assignment may error until fixed." >&2
fi
cd "$ROOT"

export CHURCHHUB_ROOT="$ROOT"

echo "==> Rotate PM2 logs (avoid stale errors from prior deploys)"
rotate_pm2_logs

start_church_hub_api

echo "==> PM2 restart web (always after successful standalone build)"
pm2 delete church-hub-web 2>/dev/null || true
pm2 start "$ECOSYSTEM" --only church-hub-web --update-env

if ! wait_pm2_online church-hub-web 30; then
  deploy_failed "church-hub-web did not reach online status after start" web
fi

pm2 save

echo "==> Verify (local)"
if ! wait_http_ok "http://127.0.0.1:${API_PORT}/api/v1/health" "api health" 30; then
  deploy_failed "church-hub-api not responding on :${API_PORT}/api/v1/health" api
fi

if ! wait_http_ok "http://127.0.0.1:${WEB_PORT}/shortpush" "web /shortpush" 30; then
  deploy_failed "church-hub-web not responding on :${WEB_PORT}/shortpush — deploy aborted (fix before nginx serves 502)" web
fi

if ! wait_http_ok "http://127.0.0.1:${WEB_PORT}/contact" "web /contact" 15; then
  deploy_failed "web /contact not reachable on :${WEB_PORT} — contact page missing from build" web
fi

if ! wait_http_ok "http://127.0.0.1:${WEB_PORT}/images/auth-side-visual.svg" "auth image" 15; then
  deploy_failed "web static assets not reachable on :${WEB_PORT}" web
fi

echo "$FULL_SHA" >"$LAST_SHA_FILE"
echo "Deployed $GIT_COMMIT under PM2. Nginx: / -> ${WEB_PORT}, /api/ -> ${API_PORT}"
