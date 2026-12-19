# Phase 4 — R1 + R2 report packages

Charter: `PHASE-4-R1-R2-PACKAGES`

## Chain (R1)

1. **Cell** — existing `CellReport` rows with form `WEEKLY_REPORT` (unchanged submit path).
2. **Zone** — weekly package composes branch weeklies for cells in the zone org unit (Monday-week UTC).
3. **District** — quarterly package bundles **submitted** zone weekly packages in the quarter.
4. **Province** — quarterly package bundles **submitted** district quarterly packages (or direct zone weeklies when no districts).

Compose creates/refreshes a **DRAFT**; **Submit** locks the package (`SUBMITTED`) so downstream compose can include it. A parent org leader may **return** a submitted package (`RETURNED` / UI `returned`) so the author can revise and **resubmit**.

## Read (top-down)

Hub leaders see packages for org units in their viewer scope (`filterOrgUnitsForViewer`). Package detail lists branch reports or child packages for drill-down.

## RBAC

| Actor | Compose | Submit | Return | Read |
|-------|---------|--------|--------|------|
| Admin / Pastor | Any unit | Any unit | Any submitted | All in church |
| Zonal / District / Provincial primary | Own `leaderOrgUnitId` | Own unit | Child unit packages | Scoped tree |
| Org assistant | Own assisted unit | On behalf (`CELL_REPORT_PACKAGE_SUBMITTED_ON_BEHALF`) | No | Assisted unit |
| Cell minister only | No | No | No | No |
| Deputies | No | No | No | No |

Requires `ministryCellsOrgHierarchy` enabled (Phase 2).

## Extensions (same phase)

- **Form kinds** — `MONTHLY_CELL_REPORT`, `QUARTERLY_CELL_REPORT` (seeded with default forms; **auto-backfilled** on `GET` forms list when a church already had forms; rolled into zone weekly compose via `CELL_PACKAGE_ROLLUP_FORM_KINDS`).
- **Email digest** — HTML digest to the **parent org unit leader** on submit (zone/district). Root **provincial** packages also notify active **ADMIN/PASTOR** users when the unit leader has no parent. Overseers are used as fallback when a parent leader has no email. Controlled by `settings.ministryCellsReportPackageSla.emailDigestOnSubmit` (default true). Manual `POST …/email-digest` ignores that flag; RBAC matches **return**, plus provincial leaders may digest their own submitted provincial package.
- **Client PDF** — `downloadReportPackagePdf` in the Report packages panel (submitted packages).
- **SLA** — Hourly job (`CellReportPackageSlaScheduler`) scans only churches with zone org units and hierarchy enabled; dedupe via Redis `SET NX` (memory fallback). Overdue zone weekly packages and branch `WEEKLY_REPORT` rows notify leaders (+ email for zone packages). Tunable via `settings.ministryCellsReportPackageSla`.
- **Return** — `POST …/return` with reason; in-app notification to package org leader; audits `CELL_REPORT_PACKAGE_RETURNED`.

## Out of scope

Analytics on report body content.