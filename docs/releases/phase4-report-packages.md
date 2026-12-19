# Phase 4 — Report packages (`PHASE-4-R1-R2-PACKAGES`)

Detail: `docs/product/cell-report-packages-phase4.md`

## Database

`npx prisma migrate deploy` — migrations `20261216180000_cell_report_packages_phase4`, `20261216200000_cell_report_package_extensions`

## Platform release broadcast

```bash
cd apps/api
pnpm exec ts-node --transpile-only scripts/seed-phase4-report-packages-release.ts
```

Version: `2026.12.16-phase4-report-packages`

## Automated tests (G3)

| Suite | Path |
|-------|------|
| Package IDOR + return RBAC | `apps/api/src/modules/ministry-cells/cell-report-packages.security.spec.ts` |
| Period helpers | `apps/api/src/modules/ministry-cells/cell-report-period.util.spec.ts` |
| Digest HTML escaping | `apps/api/src/modules/ministry-cells/cell-report-package-email.util.spec.ts` |
| SLA settings parse | `apps/api/src/modules/ministry-cells/ministry-cells-report-package-sla-settings.spec.ts` |
| SLA scheduler scope + rollup form backfill | `cell-report-package-sla.service.spec.ts`, `cell-rollup-form-seed.util.spec.ts` |
| Module gate mapping | `ministry-cells-module-route.security.spec.ts` |
| Redis dedupe helper | `apps/api/src/common/cache/redis-cache.service.spec.ts` |

```bash
cd apps/api
pnpm exec jest cell-report-packages.security.spec.ts cell-report-period.util.spec.ts --runInBand
```

## API E2E (G5)

```bash
cd apps/web
npx playwright test e2e/phase4-report-packages-api.spec.ts e2e/ministry-cells-pentest-api.spec.ts
```

## Smoke checklist (manual)

- [ ] Cells submit `WEEKLY_REPORT` for a week.
- [ ] Zonal leader composes + submits zone weekly; district composes quarterly; provincial composes quarterly.
- [ ] Org assistant submit emits on-behalf audit.
- [ ] Cross-church package read fails.

## Audit (G4)

- `CELL_REPORT_PACKAGE_COMPOSED` / `CELL_REPORT_PACKAGE_COMPOSED_BY_STAFF`
- `CELL_REPORT_PACKAGE_SUBMITTED`
- `CELL_REPORT_PACKAGE_SUBMITTED_ON_BEHALF`
- `CELL_REPORT_PACKAGE_RETURNED`
- `CELL_REPORT_PACKAGE_DIGEST_EMAILED` (when an email was sent)

## Production gate

**Phase 4 code complete** — operator closes G1/G2/G6 on deploy.