#!/usr/bin/env bash
# Run Prisma CLI with repo-root .env (production DATABASE_URL).
# Usage (from anywhere):
#   /www/wwwroot/church-hub.wazconnect.com/scripts/deploy/prisma.sh migrate status
#   /www/wwwroot/church-hub.wazconnect.com/scripts/deploy/prisma.sh migrate deploy

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${CHURCHHUB_ROOT:-$(cd "$SCRIPT_DIR/../.." && pwd)}"

# shellcheck source=load-dotenv.sh
source "$SCRIPT_DIR/load-dotenv.sh"
load_dotenv "$ROOT/.env"

cd "$ROOT/apps/api"
exec npx prisma "$@"