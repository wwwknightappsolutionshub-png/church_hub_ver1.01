import type { Prisma } from '@prisma/client';
import type { CellMembershipLeadsHub } from './ministry-cells-access.service';

/** DB pre-filter for membership leads; postcode-only rows still need suggest + assertLeadVisible. */
export function cellMembershipLeadsListWhere(
  churchId: string,
  hub: CellMembershipLeadsHub,
): Prisma.FollowUpWhereInput {
  const base: Prisma.FollowUpWhereInput = {
    churchId,
    archivedAt: null,
    contactPostcode: { not: null },
    cellMembershipLeadAssignedAt: null,
  };
  if (hub.role === 'admin' || hub.role === 'pastor') return base;
  if (hub.role === 'provincialLeader' && hub.leaderProvinceId) {
    const branchOr: Prisma.CellBranchWhereInput[] = [{ provinceId: hub.leaderProvinceId }];
    if (hub.orgHierarchyEnabled && hub.scopedZoneOrgUnitIds.length) {
      branchOr.push({ zoneOrgUnitId: { in: hub.scopedZoneOrgUnitIds } });
    }
    return {
      ...base,
      OR: [
        { wsfCellBranch: { is: { OR: branchOr } } },
        { wsfCellBranchId: null },
      ],
    };
  }
  if (
    (hub.role === 'zonalLeader' || hub.role === 'districtLeader') &&
    hub.scopedZoneOrgUnitIds.length
  ) {
    return {
      ...base,
      OR: [
        {
          wsfCellBranch: {
            is: { zoneOrgUnitId: { in: hub.scopedZoneOrgUnitIds } },
          },
        },
        { wsfCellBranchId: null },
      ],
    };
  }
  return { ...base, id: { in: [] } };
}