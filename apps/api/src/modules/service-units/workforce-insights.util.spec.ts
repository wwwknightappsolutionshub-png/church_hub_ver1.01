import { buildAttendanceTrend, buildWorkforceInsights } from './workforce-insights.util';

describe('workforce insights', () => {
  it('rolls attendance by Sunday date', () => {
    const trend = buildAttendanceTrend([
      { serviceUnitId: 'a', unitName: 'Alpha', serviceDate: '2026-12-07', present: 10, absent: 2 },
      { serviceUnitId: 'b', unitName: 'Beta', serviceDate: '2026-12-07', present: 8, absent: 1 },
      { serviceUnitId: 'a', unitName: 'Alpha', serviceDate: '2026-11-30', present: 12, absent: 1 },
    ]);
    expect(trend).toEqual([
      { date: '2026-11-30', present: 12, absent: 1 },
      { date: '2026-12-07', present: 18, absent: 3 },
    ]);
  });

  it('flags absent spike and projection', () => {
    const insights = buildWorkforceInsights({
      now: new Date('2026-12-10T12:00:00.000Z'),
      units: [{ id: 'u1', name: 'Music' }],
      monthlyReports: [],
      attendance: [
        { serviceUnitId: 'u1', unitName: 'Music', serviceDate: '2026-11-23', present: 20, absent: 2 },
        { serviceUnitId: 'u1', unitName: 'Music', serviceDate: '2026-11-30', present: 18, absent: 4 },
        { serviceUnitId: 'u1', unitName: 'Music', serviceDate: '2026-12-07', present: 16, absent: 10 },
      ],
    });
    expect(insights.some((row) => row.id === 'absent-spike-wow')).toBe(true);
    expect(insights.some((row) => row.id === 'projection-next-sunday')).toBe(true);
  });
});