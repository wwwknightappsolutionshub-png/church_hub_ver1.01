# Phased delivery: Cell Membership Leads + Ministry/Cells org hierarchy

**Policy:** Four sequential phases. **Phase N+1 does not start** until Phase N meets the **Production gate**. **No within-phase MVPs.** **No out-of-charter work** without a new phase or charter amendment.

Charter IDs for PRs: `PHASE-1-CELL-LEADS` | `PHASE-2-ORG-HIERARCHY` | `PHASE-3-R3-R2-ROLLUPS` | `PHASE-4-R1-R2-PACKAGES`

---

## Production gate (every phase)

| # | Requirement | Proof |
|---|-------------|--------|
| G1 | CI green on merge commit | GitHub Actions / CI log |
| G2 | `pnpm deploy:preflight` | Log or CI |
| G3 | Tenant scope + IDOR tests for new APIs | Test paths in release doc |
| G4 | Audit on mutations | Listed `action` strings |
| G5 | E2E smoke | `docs/releases/<tag>.md` signed |
| G6 | VPS deploy + `vps-verify.sh` | `/shortpush` 200 |
| G7 | `PlatformBroadcast` `kind=RELEASE` | Broadcast / seed ref |
| G8 | Scope attestation | PR references phase charter only |

## Binding out of scope (all phases unless amended)

Service-unit rota drill-down; map/workforce extras; new cell report types; extra org levels; report email digests/SLA/PDF exports not in charter (Phase 4+).

---

## Phase 1 — Cell Membership Leads (`PHASE-1-CELL-LEADS`)

**Status:** Code complete — operator closes G1/G2/G6 on deploy (`docs/releases/phase1-cell-membership-leads.md`).

### In scope

- Public `/outreach/capture`: optional UK postcode + tooltip; API + persistence to follow-up + cell suggest.
- Auto actual address (geocode) + manual edit on hub.
- **Cell Membership Leads**: table, branch override, assign → member + cell roster.
- RBAC: Admin, Pastor, Provincial (2-level `provinceId` scope).
- Leader notification + branded email; lead **CELL_WELCOME** celebration-style template.
- IDOR + throttling.

### Out of scope

Org ladder, zones, districts, R1/R2/R3 report chain and rollups.

### E2E proof

- [ ] Register with postcode → lead for provincial (manual smoke on deploy)
- [ ] Manual address + assign with branch override (manual smoke on deploy)
- [x] Cross-tenant IDOR fails (`ministry-cells-idor.security.spec.ts` + `cell-membership-leads.security.spec.ts`)
- [x] API E2E guard (`apps/web/e2e/phase1-cell-membership-leads-api.spec.ts`)
- [ ] Deploy verify (`vps-verify.sh` on operator deploy)

---

## Phase 2 — Org ladder + tree (`PHASE-2-ORG-HIERARCHY`)

**Status:** Code complete — operator closes G1/G2/G6 on deploy (`docs/releases/phase2-org-hierarchy.md`).

Per-church `ministryCellsOrgHierarchy` flag; ladder config; `CellOrgUnit` tree; leaders/assistants; migration propose/approve. **No** R1/R2/R3 rollups or report chain.

### E2E proof

- [ ] Admin org ladder + migration approve (manual smoke on deploy)
- [x] Cross-tenant / unit IDOR (`cell-org-hierarchy.security.spec.ts`, `ministry-cells-access.org.spec.ts`)
- [x] API E2E guard (`apps/web/e2e/phase2-org-hierarchy-api.spec.ts`)
- [ ] Deploy verify (`vps-verify.sh` on operator deploy)

---

## Phase 3 — R3 leads filter + R2 rollups (`PHASE-3-R3-R2-ROLLUPS`)

**Status:** Code complete — operator closes G1/G2/G6 on deploy (`docs/releases/phase3-org-rollups.md`).

Subtree leads filter for Admin/Pastor/Provincial (+ zonal/district when org on); zonal/district/provincial roster + attendance + fixed KPI analytics via **Area rollups**. **No** R1/R2 packages.

### E2E proof

- [ ] Zonal/district leads scoped to org subtree (manual smoke on deploy)
- [x] Cross-tenant / scope IDOR (`cell-membership-leads.security.spec.ts`, `cell-org-rollups.security.spec.ts`)
- [x] API E2E guard (`apps/web/e2e/phase3-org-rollups-api.spec.ts`)
- [ ] Deploy verify (`vps-verify.sh` on operator deploy)

---

## Phase 4 — R1 + R2 packages (`PHASE-4-R1-R2-PACKAGES`)

**Status:** Code complete — operator closes G1/G2/G6 on deploy (`docs/releases/phase4-report-packages.md`).

Weekly cell reports → zonal → district quarterly → provincial; packages + top-down read; assistant on-behalf audit.

### E2E proof

- [ ] Full compose/submit chain on staging (manual smoke)
- [x] IDOR + period tests (`cell-report-packages.security.spec.ts`, `cell-report-period.util.spec.ts`)
- [x] API E2E guard (`apps/web/e2e/phase4-report-packages-api.spec.ts`)
- [ ] Deploy verify (`vps-verify.sh` on operator deploy)

---

## Product decisions (reference)

Cell = `CellBranch`; one cell per member; virtual zone/district rollup (Phase 2+). Ladder configurable per church. Re-parent: Admin, Pastor, Provincial. One seat among z/d/p; cell minister separate. Assistants submit report rollups on behalf (Phase 4). Leads: Admin/Pastor/Provincial; zonal/district when org hierarchy on (Phase 3).