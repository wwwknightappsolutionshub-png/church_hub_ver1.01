# Phase 3 — R3 leads filter + R2 org rollups

Charter: `PHASE-3-R3-R2-ROLLUPS` in `docs/product/phased-delivery-cell-leads-and-org.md`

## R3 — Subtree membership leads filter

When `ministryCellsOrgHierarchy` is enabled:

- **Zonal** and **district** primary leaders may open **Cell Membership Leads** (not deputies or org assistants).
- List, patch, and assign enforce org scope via branch `zoneOrgUnitId` ∈ leader `scopedZoneOrgUnitIds`.
- **Provincial** leaders retain province scope; when org is on, branches in the leader’s org subtree also qualify.

Admin and Pastor see all leads for the church.

List queries pre-filter by province / zone in SQL (`cell-membership-leads-list-scope.util.ts`); postcode-only rows still pass through `assertLeadVisible` after branch suggest.

## R2 — Org-level rollups (dashboard only)

`GET /ministry-cells/org-rollups?from=&to=` (hub leaders only):

- Returns KPI rows per visible org unit (province / district / zone): branch count, member count, average attendance, report compliance %, and per-branch roster lines.
- Uses the same branch visibility rules as analytics (`branchWhere` / org zone scope).
- When hierarchy is disabled, returns `{ orgHierarchyEnabled: false, units: [] }`.

**Out of scope (Phase 4):** R1/R2 report packages, emailed digests, SLA, PDF exports.

## UI

- Ministry → Cells → **Area rollups** tab when `canViewOrgRollups`.
- Leads tab gated by `canViewLeads` from `/ministry-cells/context`.

## Dual seat: cell minister + org leader

When the same user leads a cell branch and a z/d/p org unit, `resolveRole` keeps `role: cellLeader` and sets `hubOrgRole` for hub APIs (leads, rollups, analytics branch scope, org tree filter). The web app shows hub tabs when `hubOrgRole` is set.

## RBAC summary

| Role | Leads (org on) | Org rollups |
|------|----------------|-------------|
| Admin / Pastor | All | All units |
| Provincial primary | Province / org subtree | Province subtree units |
| District primary | District zone subtree | District + child zones |
| Zonal primary | Own zone | Own zone unit |
| Deputies / org assistants | No | Hub analytics rules only |