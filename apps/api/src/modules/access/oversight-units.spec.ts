import { splitOversightUnits } from './oversight-units';

describe('splitOversightUnits', () => {
  it('grants the workforce menu only to Elders Team admin, assistant, and secretary', () => {
    const split = splitOversightUnits([
      { id: 'elders', name: 'Workforce', isUnitAdmin: true, role: 'UNIT_ADMIN' },
      { id: 'elders-asst', name: 'Workforce', isUnitAdmin: false, role: 'ASSISTANT' },
      { id: 'elders-sec', name: 'Elders Team', isUnitAdmin: false, role: 'SECRETARY' },
      { id: 'choir', name: 'Choir', isUnitAdmin: true, role: 'UNIT_ADMIN' },
      { id: 'member-only', name: 'Elders Team', isUnitAdmin: false, role: 'MEMBER' },
    ]);
    expect(split.workforceLeaderUnitIds).toEqual(['elders', 'elders-asst', 'elders-sec']);
    expect(split.otherServiceUnitIds).toEqual(['choir']);
  });

  it('does not treat a plain Elders Team member as a workforce leader', () => {
    const split = splitOversightUnits([
      { id: 'elders', name: 'Elders Team', isUnitAdmin: false, role: null },
    ]);
    expect(split.workforceLeaderUnitIds).toEqual([]);
    expect(split.otherServiceUnitIds).toEqual([]);
  });
});
