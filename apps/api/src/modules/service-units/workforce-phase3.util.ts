import { londonDateKey } from './workforce-oversight.util';

export type WorkforceCalendarItem = {
  name: string;
  event: string;
  kind: 'birthday' | 'occasion' | 'meeting';
};

export function shouldEmailFirstUnread(existingUnread: number): boolean {
  return existingUnread === 0;
}

export function canOpenWorkforceThread(input: {
  senderIsWorkforceLeader: boolean;
  senderIsChurchContact: boolean;
  recipientIsWorkforceLeader: boolean;
  recipientIsChurchContact: boolean;
}): boolean {
  if (input.senderIsWorkforceLeader && input.recipientIsChurchContact) return true;
  if (input.senderIsChurchContact && input.recipientIsWorkforceLeader) return true;
  return false;
}

function monthDays(month: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return [];
  const year = Number(match[1]);
  const monthIndex = Number(match[2]);
  const last = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const days: string[] = [];
  for (let day = 1; day <= last; day += 1) {
    days.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

function monthDay(value: Date): string {
  return `${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

export function buildWorkforceCalendar(input: {
  month: string;
  members: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth: Date | null;
    specialOccasion: string | null;
    specialOccasionDate: Date | null;
  }>;
  meetings: Array<{ title: string; unitName: string; startsAt: Date }>;
}): Array<{ date: string; items: WorkforceCalendarItem[] }> {
  const days = monthDays(input.month);
  const byDate = new Map<string, WorkforceCalendarItem[]>(days.map((day) => [day, []]));
  for (const member of input.members) {
    const name = `${member.firstName} ${member.lastName}`.trim();
    if (member.dateOfBirth) {
      const date = `${input.month}-${monthDay(member.dateOfBirth).slice(3)}`;
      const bucket = byDate.get(date);
      if (bucket) bucket.push({ name, event: 'Birthday', kind: 'birthday' });
    }
    if (member.specialOccasionDate) {
      const date = `${input.month}-${monthDay(member.specialOccasionDate).slice(3)}`;
      const bucket = byDate.get(date);
      if (bucket) {
        bucket.push({
          name,
          event: member.specialOccasion?.trim() || 'Special occasion',
          kind: 'occasion',
        });
      }
    }
  }
  for (const meeting of input.meetings) {
    const date = londonDateKey(meeting.startsAt);
    const bucket = byDate.get(date);
    if (bucket) bucket.push({ name: meeting.unitName, event: meeting.title, kind: 'meeting' });
  }
  return days.map((date) => ({ date, items: byDate.get(date) ?? [] }));
}
