import { buildOrgMonthlyAttendanceRows } from './cell-org-attendance-analytics.util';

describe('buildOrgMonthlyAttendanceRows', () => {
  it('aggregates attendance by zone and calendar month', () => {
    const rows = buildOrgMonthlyAttendanceRows({
      groupBy: 'zone',
      orgUnits: [
        { id: 'zone-a', name: 'Zone A', levelKey: 'ZONE', parentId: 'dist-1' },
        { id: 'dist-1', name: 'District 1', levelKey: 'DISTRICT', parentId: null },
      ],
      branchZoneById: new Map([
        ['b1', 'zone-a'],
        ['b2', 'zone-a'],
      ]),
      branchIdsInScope: new Set(['b1', 'b2']),
      attendance: [
        {
          branchId: 'b1',
          presentCount: 10,
          meetingDate: new Date('2026-03-07T12:00:00Z'),
          weekStart: new Date('2026-03-02T00:00:00Z'),
        },
        {
          branchId: 'b2',
          presentCount: 8,
          meetingDate: new Date('2026-03-14T12:00:00Z'),
          weekStart: new Date('2026-03-09T00:00:00Z'),
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].orgUnitId).toBe('zone-a');
    expect(rows[0].month).toBe('2026-03');
    expect(rows[0].totalPresent).toBe(18);
    expect(rows[0].meetingCount).toBe(2);
    expect(rows[0].branchesReporting).toBe(2);
    expect(rows[0].branchCount).toBe(2);
  });
});