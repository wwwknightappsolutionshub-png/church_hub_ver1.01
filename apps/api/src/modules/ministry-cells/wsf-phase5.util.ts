import { londonDateKey } from '../service-units/workforce-oversight.util';
import { buildWorkforceCalendar, type WorkforceCalendarItem } from '../service-units/workforce-phase3.util';

export function canOpenWsfThread(input: {
  senderIsCellLeader: boolean;
  senderIsContact: boolean;
  recipientIsCellLeader: boolean;
  recipientIsContact: boolean;
}): boolean {
  if (input.senderIsCellLeader && input.recipientIsContact) return true;
  if (input.senderIsContact && input.recipientIsCellLeader) return true;
  return false;
}

export function inviteChannels(input: { hasPhone: boolean; whatsAppConnected: boolean }): Array<'EMAIL' | 'IN_APP' | 'WHATSAPP'> {
  if (input.hasPhone && input.whatsAppConnected) return ['EMAIL', 'IN_APP', 'WHATSAPP'];
  return ['EMAIL', 'IN_APP'];
}

export function fillInvite(body: string, name: string, church: string): string {
  return body.replaceAll('{{name}}', name).replaceAll('{{church}}', church);
}

export function buildWsfCalendar(input: {
  month: string;
  members: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth: Date | null;
    specialOccasion: string | null;
    specialOccasionDate: Date | null;
  }>;
  events: Array<{ title: string; kind: string; startsAt: Date }>;
}): Array<{ date: string; items: WorkforceCalendarItem[] }> {
  const days = buildWorkforceCalendar({
    month: input.month,
    members: input.members,
    meetings: input.events
      .filter((event) => event.kind !== 'BIRTHDAY')
      .map((event) => ({
        title: event.kind === 'ANNIVERSARY' ? 'Anniversary' : 'Church event',
        unitName: event.title,
        startsAt: event.startsAt,
      })),
  });
  for (const event of input.events) {
    if (event.kind !== 'BIRTHDAY') continue;
    const date = londonDateKey(event.startsAt);
    const day = days.find((row) => row.date === date);
    if (day) day.items.push({ name: event.title, event: 'Birthday', kind: 'birthday' });
  }
  return days;
}
