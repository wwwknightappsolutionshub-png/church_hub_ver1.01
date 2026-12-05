import {
  buildMonthlyReportCounts,
  buildSundayRollCall,
  buildUnitGrowth,
  isLondonSunday,
} from './workforce-oversight.util';

describe('workforce oversight rollup', () => {
  it('counts only London Sundays and keeps a unit with no roll call', () => {
    const sunday = new Date('2026-08-02T10:00:00.000Z');
    const monday = new Date('2026-08-03T10:00:00.000Z');
    expect(isLondonSunday(sunday)).toBe(true);
    expect(isLondonSunday(monday)).toBe(false);
    const rows = buildSundayRollCall({
      units: [
        { id: 'choir', name: 'Choir' },
        { id: 'ushers', name: 'Ushering' },
      ],
      from: new Date('2026-08-02T00:00:00.000Z'),
      to: new Date('2026-08-02T23:00:00.000Z'),
      records: [
        { serviceUnitId: 'choir', serviceDate: sunday, present: true },
        { serviceUnitId: 'choir', serviceDate: sunday, present: false },
        { serviceUnitId: 'choir', serviceDate: monday, present: true },
      ],
    });
    expect(rows).toEqual([
      { serviceUnitId: 'choir', unitName: 'Choir', serviceDate: '2026-08-02', present: 1, absent: 1 },
      { serviceUnitId: 'ushers', unitName: 'Ushering', serviceDate: '2026-08-02', present: 0, absent: 0 },
    ]);
  });

  it('counts meeting reports by month and unit growth inside the range', () => {
    expect(
      buildMonthlyReportCounts([
        { serviceUnitId: 'choir', unitName: 'Choir', createdAt: new Date('2026-08-04T12:00:00.000Z') },
        { serviceUnitId: 'choir', unitName: 'Choir', createdAt: new Date('2026-08-18T12:00:00.000Z') },
      ]),
    ).toEqual([{ serviceUnitId: 'choir', unitName: 'Choir', month: '2026-08', sent: 2 }]);

    expect(
      buildUnitGrowth({
        units: [{ id: 'choir', name: 'Choir' }],
        from: new Date('2026-08-01T00:00:00.000Z'),
        to: new Date('2026-09-01T00:00:00.000Z'),
        joinedAt: [
          { serviceUnitId: 'choir', joinedAt: new Date('2026-07-01T00:00:00.000Z') },
          { serviceUnitId: 'choir', joinedAt: new Date('2026-08-15T00:00:00.000Z') },
        ],
      }),
    ).toEqual([
      { serviceUnitId: 'choir', unitName: 'Choir', membersAtStart: 1, joined: 1, membersAtEnd: 2 },
    ]);
  });
});
