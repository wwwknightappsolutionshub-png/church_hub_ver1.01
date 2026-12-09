# Post-delivery audit — workforce reporting (2026-12-07)

| ID | Requirement | Status |
|----|-------------|--------|
| R1 | `workforce_reporting_assignments` + RLS | Done |
| R2 | `/access/workforce-reporting-assignments/*` + `GET /workforce/reporting-scope` | Done |
| R3 | Leader scope = assignments only (2a, no backfill) | Done |
| R4 | Admin `/admin/workforce-*` + `AdminWorkforceReporting` on `/dashboard` | Done |
| R5 | Settings UI workforce reporting | Done |
| R6 | `workforceReportingUnitIds` on `/auth/me` | Done |
| R7 | Audit `WORKFORCE_REPORTING_ASSIGNMENT_CHANGED` | Done |
| R8 | IDOR specs (assignments + oversight unit) | Done (`npx jest` workforce *security* + service specs green locally) |
| R9 | Meeting reports + monthly/growth charts | Done |
| R10 | `WORKFORCE_PAGE_COPY` updated | Done |
| R11 | RELEASE seed script | Done (`scripts/seed-workforce-reporting-release.ts`) |

**Manual:** Run migration, assign units per leader, verify leader with 0 assignments sees empty reports, admin sees all on dashboard.

## Security review (session unpushed) — findings fixed in code

| Severity | Issue | Fix |
|----------|--------|-----|
| High | Workforce `analytics` exposed church-wide `followUp` pipeline stages to assignment-scoped leaders | Omit church-wide pipeline unless `unitIds` is null/undefined (admin path) |
| High | Workforce `overview` used all church members for gender/age/growth | Scope to members in assigned units only when `memberId` present |
| High | Admin `workforce-attendance` / `meeting-reports` ignored `unitId` filter on row queries | Pass scoped `unitIds` into service when `unitId` query set |
| Medium | `ctx.memberId!` allowed undefined scope edge cases | `assertLeader` requires linked `memberId`; remove non-null assertions |
| Medium | React Query key collision between admin and workforce reporting | Include `apiPrefix` in query keys |
| Low | Unbounded `serviceUnitIds` on assignment replace | `@ArrayMaxSize(200)` on DTO |
| Low | Assignment rows not re-validating unit `churchId` on read | Filter assignments where `serviceUnit.churchId` matches |
| Low | `attendanceInsights` queried weekly reports with empty unit scope | Early return when filtered units are empty |
| Low | Stale unit test assumed attendance queries without mocked reporting units | Mock `serviceUnit.findMany` in tenant gate spec |

**Residual (accepted / follow-up):** `GET /workforce/message-templates` returns church-wide follow-up templates to any workforce leader (pre-existing; templates are not unit-scoped in the data model). Run migration + RELEASE seed before prod.