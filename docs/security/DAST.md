# Dynamic application security testing (DAST)

## Scheduled / manual ZAP baseline

1. Point at **staging** (never prod without change control): set `STAGING_URL` to the site root.
2. From repo root:

```bash
STAGING_URL=https://your-staging-host ./scripts/security/zap-baseline.sh
```

Reports land in `artifacts/zap/` (`zap-baseline-report.html` and `.json`). Requires Docker.

## GitHub Actions

Workflow **Security DAST (ZAP baseline)** (`workflow_dispatch`) runs the same scan when repository secret `STAGING_URL` is configured.

Review high/medium findings; cross-check with tenant JWT tests (`pnpm --filter @church-hub/api test:security:idor-e2e`) before release.