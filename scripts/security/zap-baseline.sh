#!/usr/bin/env bash
# OWASP ZAP baseline scan against a running Church_Hub API (staging recommended).
# Usage: STAGING_URL=https://church-hub.example ./scripts/security/zap-baseline.sh
set -euo pipefail

TARGET="${STAGING_URL:-}"
if [[ -z "$TARGET" ]]; then
  echo "Set STAGING_URL (e.g. https://church-hub.wazconnect.com)" >&2
  exit 1
fi

REPORT_DIR="${ZAP_REPORT_DIR:-./artifacts/zap}"
mkdir -p "$REPORT_DIR"

docker run --rm \
  -v "$REPORT_DIR:/zap/wrk:rw" \
  owasp/zap2docker-stable zap-baseline.py \
  -t "$TARGET" \
  -r zap-baseline-report.html \
  -J zap-baseline-report.json \
  -I

echo "Reports written under $REPORT_DIR"

if [[ "${ZAP_FAIL_ON_HIGH:-true}" == "true" ]]; then
  node "$(dirname "$0")/zap-fail-on-high.mjs" "$REPORT_DIR/zap-baseline-report.json"
fi