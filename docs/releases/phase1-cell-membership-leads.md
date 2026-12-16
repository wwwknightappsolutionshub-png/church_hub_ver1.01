# Phase 1 — Cell Membership Leads (`PHASE-1-CELL-LEADS`)

Charter: `docs/product/phased-delivery-cell-leads-and-org.md`

## Database

- Run `npx prisma migrate deploy` (migration `20261216120000_cell_membership_leads_phase1`).

## Platform release broadcast

```bash
cd apps/api
pnpm exec ts-node --transpile-only scripts/seed-cell-membership-leads-phase1-release.ts
```

Version: `2026.12.16-cell-membership-leads-phase1`

## Automated tests (G3)

| Suite | Path |
|-------|------|
| Provincial scope + assign | `apps/api/src/modules/ministry-cells/cell-membership-leads.security.spec.ts` |
| Workspace mismatch (leads hub) | `apps/api/src/modules/ministry-cells/ministry-cells-idor.security.spec.ts` |

```bash
cd apps/api
pnpm exec jest cell-membership-leads.security.spec.ts ministry-cells-idor.security.spec.ts --runInBand
```

## API E2E (G5 automated)

```bash
cd apps/web
npx playwright test e2e/phase1-cell-membership-leads-api.spec.ts
```

## Smoke checklist (G5 — manual on staging/prod)

- [ ] Public `/outreach/capture?code=…` — UK phone shows optional postcode; submit with postcode.
- [ ] Ministry/Cells → **Cell Membership Leads** (Admin, Pastor, or primary Provincial): row appears with geocoded address.
- [ ] Override branch → **Assign** → member on cell roster; leader notification + lead `CELL_WELCOME` email if email provided.
- [ ] Communications → Celebrations → **Cell membership welcome** template saves.

## Audit actions (G4)

- `CELL_MEMBERSHIP_LEAD_UPDATED`
- `CELL_MEMBERSHIP_LEAD_ASSIGNED`

## Production gate sign-off

| Gate | Status | Proof |
|------|--------|--------|
| G1 CI | Pending merge | GitHub Actions on merge commit |
| G2 Preflight | Run in CI / Linux | `pnpm deploy:preflight` |
| G3 IDOR | Done | Spec paths above + local jest green |
| G4 Audit | Done | Actions listed |
| G5 E2E | Automated API + manual UI | Playwright `phase1-cell-membership-leads-api.spec.ts` + smoke checklist |
| G6 VPS verify | Operator on deploy | `scripts/deploy/vps-verify.sh` → `/shortpush` 200 |
| G7 RELEASE | Script ready | `seed-cell-membership-leads-phase1-release.ts` |
| G8 Scope | Done | Phase 1 charter only |

**Phase 1 code complete** — operator closes G1/G2/G6 on deploy tag.