# Dynamic application security testing (DAST)

## Scheduled / manual ZAP baseline

1. Point at **staging** (never prod without change control): set `STAGING_URL` to the site root.
2. From repo root:

```bash
STAGING_URL=https://your-staging-host ./scripts/security/zap-baseline.sh
```

Reports land in `artifacts/zap/` (`zap-baseline-report.html` and `.json`). Requires Docker.

## GitHub Actions

Workflow **Security DAST (ZAP baseline)** runs when:

- `STAGING_URL` repository secret is set, and
- you trigger **workflow_dispatch**, the weekly schedule, or **CI completes successfully** on `main` / `master` / `develop`.

The scan fails the job if ZAP reports any **High** findings (`ZAP_FAIL_ON_HIGH`, default `true`). Reports are uploaded as workflow artifacts.

Review medium findings manually; cross-check with Postgres-backed IDOR tests before release:

```bash
pnpm --filter @church-hub/api test:security:idor-e2e
```

(CI runs this after `test:security` on every push/PR.)

## Protected uploads

Production requires `UPLOAD_URL_SIGNING_SECRET` (≥32 chars). API responses sign `/api/v1/uploads/` URLs for sermon, cell, department, profile, and member trees; static middleware rejects unsigned requests in production.