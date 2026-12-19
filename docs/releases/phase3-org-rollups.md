# Phase 3 — R3 leads filter + R2 rollups (`PHASE-3-R3-R2-ROLLUPS`)

Charter: `docs/product/phased-delivery-cell-leads-and-org.md`  
Detail: `docs/product/cell-org-rollups-phase3.md`

**Prerequisites:** Phase 1 leads + Phase 2 org hierarchy migrations deployed.

## Platform release broadcast

```bash
cd apps/api
pnpm exec ts-node --transpile-only scripts/seed-phase3-org-rollups-release.ts
```

Version: `2026.12.16-phase3-org-rollups`

## Automated tests (G3)

| Suite | Path |
|-------|------|
| Scoped leads | `cell-membership-leads.security.spec.ts`, `cell-membership-leads-list-scope.util.spec.ts` |
| Org rollups IDOR | `apps/api/src/modules/ministry-cells/cell-org-rollups.security.spec.ts` |
| Hub scope (dual cell + org seat) | `apps/api/src/modules/ministry-cells/cell-hub-scope.util.spec.ts` |
| Leads hub + org roles | `ministry-cells-access.org.spec.ts` |
| Regression | `cell-org-hierarchy.security.spec.ts` |

```bash
cd apps/api
pnpm exec jest cell-membership-leads.security.spec.ts cell-membership-leads-list-scope.util.spec.ts cell-org-rollups.security.spec.ts cell-hub-scope.util.spec.ts ministry-cells-access.org.spec.ts cell-org-hierarchy.security.spec.ts --runInBand
```

## API E2E (G5 automated)

```bash
cd apps/web
npx playwright test e2e/phase3-org-rollups-api.spec.ts
```

## Smoke checklist (G5 — manual)

- [ ] Zonal leader: **Cell Membership Leads** shows only leads mapping to cells in their zone.
- [ ] District leader: leads + **Area rollups** cover child zones.
- [ ] Provincial / Admin: rollups include province/district/zone cards with branch tables.
- [ ] Hierarchy off: **Area rollups** tab hidden; leads unchanged (admin/pastor/provincial).

## Audit actions (G4)

No new mutation types — rollups are read-only. Existing lead mutations unchanged (`CELL_MEMBERSHIP_LEAD_UPDATED`, assign audit).

## Production gate sign-off

| Gate | Status | Proof |
|------|--------|--------|
| G1 CI | Pending merge | GitHub Actions |
| G2 Preflight | Run in CI / Linux | `pnpm deploy:preflight` |
| G3 IDOR | Done | Spec paths above |
| G4 Audit | N/A (read rollups) | Lead audits unchanged |
| G5 E2E | Automated API + manual UI | Playwright + smoke checklist |
| G6 VPS verify | Operator on deploy | `scripts/deploy/vps-verify.sh` |
| G7 RELEASE | Script ready | `seed-phase3-org-rollups-release.ts` |
| G8 Scope | Done | Phase 3 charter only |

**Phase 3 code complete** — operator closes G1/G2/G6 on deploy tag.