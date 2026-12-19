# Cell org hierarchy — Phase 2 product spec

**Charter:** `PHASE-2-ORG-HIERARCHY`  
**Flag:** `Church.settings.ministryCellsOrgHierarchy` (boolean). When `false`, behavior matches pre–Phase 2 (province + cell only).

## Ladder

Stored in `Church.settings.ministryCellsOrgLadder`:

- Levels: `province`, `district`, `zone` (fixed keys; labels and `enabled` configurable).
- All three levels default to **off**; churches stay on **legacy cells** until at least one level is enabled and the setup wizard is published.
- Any enabled level may be turned off again only when no org units exist at that level.
- If district disabled, zones parent directly under province (or at top level when province is also off).
- Admin/Pastor edit ladder before or after migration (not provincial deputies).

## Tree

- `CellOrgUnit` rows per enabled level; strict single parent chain.
- `CellProvince` links 1:1 to province-level org unit after migration (`cellProvinceId`).
- `CellBranch.zoneOrgUnitId` attaches cell to zone for virtual rollup (reporting in later phases).
- One leadership seat per user among province/district/zone primary leaders (`leaderUserId`).
- District/province assistants via `CellOrgUnitAssistant` (zone: leader only).
- Re-parent: Admin, Pastor, primary Provincial (within province subtree).

## Migration

1. Admin/Pastor **propose** — snapshot default `{Province} District` + `{Province} Zone` per existing province; all province cells assigned to zone.
2. **Approve** — creates units, sets `zoneOrgUnitId`, sets `ministryCellsOrgHierarchy: true`.
3. **Reject** — dismisses pending proposal.

No automatic enable without approval.

## Out of scope (Phase 2)

R1/R2/R3 report chain, dashboard rollups, leads scoped by zone/district (Phase 3+).