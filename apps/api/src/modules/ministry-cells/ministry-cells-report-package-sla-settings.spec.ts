import { parseReportPackageSlaFromSettings } from '@church-hub/shared-types';

describe('parseReportPackageSlaFromSettings', () => {
  it('returns defaults when settings missing', () => {
    const sla = parseReportPackageSlaFromSettings(undefined);
    expect(sla.weeklyPackageDueDaysAfterWeekEnd).toBe(3);
    expect(sla.emailDigestOnSubmit).toBe(true);
  });

  it('reads nested church settings', () => {
    const sla = parseReportPackageSlaFromSettings({
      ministryCellsReportPackageSla: {
        weeklyPackageDueDaysAfterWeekEnd: 7,
        branchWeeklyReportDueDaysAfterWeekEnd: 10,
        emailDigestOnSubmit: false,
      },
    });
    expect(sla.weeklyPackageDueDaysAfterWeekEnd).toBe(7);
    expect(sla.emailDigestOnSubmit).toBe(false);
  });
});