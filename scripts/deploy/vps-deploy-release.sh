#!/usr/bin/env bash
# Deploy a release tag on the VPS (checkout tag, then build + PM2).
#
# Usage:
#   cd /www/wwwroot/church-hub.wazconnect.com
#   ./scripts/deploy/vps-deploy-release.sh church_hub_ver1.12
#
# See docs/deploy/PRODUCTION.md
set -euo pipefail

TAG="${1:-}"
if [[ -z "$TAG" ]]; then
  echo "Usage: $0 <git-tag>" >&2
  echo "Example: $0 church_hub_ver1.12" >&2
  exit 1
fi

ROOT="${CHURCHHUB_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$ROOT"

echo "==> Fetch tags"
git fetch origin --tags --force

if ! git rev-parse "refs/tags/$TAG" >/dev/null 2>&1; then
  echo "ERROR: tag '$TAG' not found after fetch" >&2
  exit 1
fi

echo "==> Checkout tag $TAG"
git checkout -f "refs/tags/$TAG"

export SKIP_GIT=1
export GIT_TAG="$TAG"
exec "$ROOT/scripts/deploy/vps-update.sh"