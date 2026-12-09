import { buildWsfCalendar, canOpenWsfThread, fillInvite, inviteChannels } from './wsf-phase5.util';

describe('WSF connect and invite', () => {
  it('opens a thread between a cell leader and a church contact', () => {
    expect(
      canOpenWsfThread({
        senderIsCellLeader: true,
        senderIsContact: false,
        recipientIsCellLeader: false,
        recipientIsContact: true,
      }),
    ).toBe(true);
    expect(
      canOpenWsfThread({
        senderIsCellLeader: true,
        senderIsContact: false,
        recipientIsCellLeader: true,
        recipientIsContact: false,
      }),
    ).toBe(false);
  });

  it('keeps email and in-app when WhatsApp is unavailable', () => {
    expect(inviteChannels({ hasPhone: false, whatsAppConnected: true })).toEqual(['EMAIL', 'IN_APP']);
    expect(inviteChannels({ hasPhone: true, whatsAppConnected: false })).toEqual(['EMAIL', 'IN_APP']);
    expect(inviteChannels({ hasPhone: true, whatsAppConnected: true })).toEqual(['EMAIL', 'IN_APP', 'WHATSAPP']);
  });

  it('fills the saved invitation and colours birthdays apart from church events', () => {
    expect(fillInvite('Hello {{name}} from {{church}}', 'Ada', 'North Chapel')).toBe('Hello Ada from North Chapel');
    const days = buildWsfCalendar({
      month: '2026-08',
      members: [
        {
          firstName: 'Ada',
          lastName: 'Lovelace',
          dateOfBirth: new Date('1990-08-02T00:00:00.000Z'),
          specialOccasion: null,
          specialOccasionDate: null,
        },
      ],
      events: [{ title: 'Prayer night', kind: 'EVENT', startsAt: new Date('2026-08-02T18:00:00.000Z') }],
    });
    expect(days.find((day) => day.date === '2026-08-02')?.items).toEqual([
      { name: 'Ada Lovelace', event: 'Birthday', kind: 'birthday' },
      { name: 'Prayer night', event: 'Church event', kind: 'meeting' },
    ]);
  });
});