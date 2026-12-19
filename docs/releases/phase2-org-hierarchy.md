# Phase 2 — Org ladder + tree (`PHASE-2-ORG-HIERARCHY`)

Charter: `docs/product/phased-delivery-cell-leads-and-org.md`  
Detail: `docs/product/cell-org-hierarchy-phase2.md`

## Database

- `npx prisma migrate deploy` — migration `20261216140000_cell_org_hierarchy_phase2`

## Platform release broadcast

```bash
cd apps/api
pnpm exec ts-node --transpile-only scripts/seed-cell-org-hierarchy-phase2-release.ts
```

Version: `2026.12.16-cell-org-hierarchy-phase2`

## Automated tests (G3)

| Suite | Path |
|-------|------|
| Org hub RBAC | `apps/api/src/modules/ministry-cells/cell-org-hierarchy.security.spec.ts` |
| Org role resolution | `apps/api/src/modules/ministry-cells/ministry-cells-access.org.spec.ts` |
| Branch scope | `apps/api/src/modules/ministry-cells/cell-org-scope.util.spec.ts` |
| Leads + cells IDOR (regression) | `cell-membership-leads.security.spec.ts`, `ministry-cells-idor.security.spec.ts` |

```bash
cd apps/api
pnpm exec jest cell-org-hierarchy.security.spec.ts ministry-cells-access.org.spec.ts cell-org-scope.util.spec.ts --runInBand
```

## API E2E (G5 automated)

```bash
cd apps/web
npx playwright test e2e/phase2-org-hierarchy-api.spec.ts
```

## Smoke checklist (G5 — manual on staging/prod)

- [ ] Admin: **Org structure** — ladder, migration propose/approve/reject, unit leader + reparent.
- [ ] Flag off: provinces-only behavior unchanged.
- [ ] Zonal/district leader: branch list scoped to org subtree; org unit self-edit.
- [ ] Provincial: org units in province editable; ladder/migration admin-only.

## Audit actions (G4)

- `CELL_ORG_LADDER_UPDATED`
- `CELL_ORG_UNIT_UPDATED`
- `CELL_ORG_UNIT_REPARENTED`
- `CELL_ORG_MIGRATION_PROPOSED` / `_APPROVED` / `_REJECTED`

## Production gate sign-off

| Gate | Status | Proof |
|------|--------|--------|
| G1 CI | Pending merge | GitHub Actions on merge commit |
| G2 Preflight | Run in CI / Linux | `pnpm deploy:preflight` |
| G3 IDOR | Done | Spec paths above + local jest green |
| G4 Audit | Done | Actions listed |
| G5 E2E | Automated API + manual UI | Playwright `phase2-org-hierarchy-api.spec.ts` + smoke checklist |
| G6 VPS verify | Operator on deploy | `scripts/deploy/vps-verify.sh` |
| G7 RELEASE | Script ready | `seed-cell-org-hierarchy-phase2-release.ts` |
| G8 Scope | Done | Phase 2 charter only |

**Phase 2 code complete** — operator closes G1/G2/G6 on deploy tag.