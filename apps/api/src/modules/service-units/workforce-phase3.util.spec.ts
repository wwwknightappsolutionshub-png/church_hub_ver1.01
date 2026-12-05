import { buildWorkforceCalendar, canOpenWorkforceThread, shouldEmailFirstUnread } from './workforce-phase3.util';

describe('workforce phase 3 rules', () => {
  it('emails only when the thread has no unread message', () => {
    expect(shouldEmailFirstUnread(0)).toBe(true);
    expect(shouldEmailFirstUnread(2)).toBe(false);
  });

  it('opens a thread only between a workforce leader and a church contact', () => {
    expect(
      canOpenWorkforceThread({
        senderIsWorkforceLeader: true,
        senderIsChurchContact: false,
        recipientIsWorkforceLeader: false,
        recipientIsChurchContact: true,
      }),
    ).toBe(true);
    expect(
      canOpenWorkforceThread({
        senderIsWorkforceLeader: true,
        senderIsChurchContact: false,
        recipientIsWorkforceLeader: true,
        recipientIsChurchContact: false,
      }),
    ).toBe(false);
    expect(
      canOpenWorkforceThread({
        senderIsWorkforceLeader: false,
        senderIsChurchContact: true,
        recipientIsWorkforceLeader: false,
        recipientIsChurchContact: true,
      }),
    ).toBe(false);
  });

  it('marks birthdays separately from meetings and special occasions', () => {
    const days = buildWorkforceCalendar({
      month: '2026-08',
      members: [
        {
          firstName: 'Ada',
          lastName: 'Lovelace',
          dateOfBirth: new Date('1990-08-02T00:00:00.000Z'),
          specialOccasion: 'Wedding anniversary',
          specialOccasionDate: new Date('2010-08-09T00:00:00.000Z'),
        },
      ],
      meetings: [{ title: 'Choir rehearsal', unitName: 'Choir', startsAt: new Date('2026-08-02T15:00:00.000Z') }],
    });
    const sunday = days.find((day) => day.date === '2026-08-02');
    const anniversary = days.find((day) => day.date === '2026-08-09');
    expect(sunday?.items).toEqual([
      { name: 'Ada Lovelace', event: 'Birthday', kind: 'birthday' },
      { name: 'Choir', event: 'Choir rehearsal', kind: 'meeting' },
    ]);
    expect(anniversary?.items).toEqual([
      { name: 'Ada Lovelace', event: 'Wedding anniversary', kind: 'occasion' },
    ]);
  });
});
