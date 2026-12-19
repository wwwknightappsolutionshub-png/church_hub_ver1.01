'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { CalendarDayDetailInline } from '@/components/oversight/CalendarDayDetailInline';
import { Button } from '@/components/ui/button';
import { DASHBOARD_MODAL_OVERLAY_CN, dashboardModalPanelCn } from '@/components/ui/responsive-dashboard-modal';

type CalendarItem = { name: string; event: string; kind: 'birthday' | 'occasion' | 'meeting' };
type CalendarDay = { date: string; items: CalendarItem[] };
type CalendarResponse = { units: Array<{ id: string; name: string }>; days: CalendarDay[] };
type Recipient = { id: string; name: string; kind: string };
type Thread = { id: string; personName: string; personKind: string; lastBody: string; lastAt: string };
type ChatMessage = { id: string; body: string; mine: boolean; createdAt: string };
type AlertRow = { id: string; title: string; body: string; type: string; readAt: string | null; sentAt: string };

function monthNow() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function dayClass(items: CalendarItem[]) {
  const birthday = items.some((item) => item.kind === 'birthday');
  const other = items.some((item) => item.kind !== 'birthday');
  if (birthday && other) return 'border-orange-500 bg-emerald-100 text-emerald-950';
  if (birthday) return 'border-emerald-600 bg-emerald-100 text-emerald-950';
  if (other) return 'border-orange-500 bg-orange-100 text-orange-950';
  return 'border-border bg-background';
}

function errorText(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  return Array.isArray(message) ? message[0] : message || fallback;
}

export function WorkforceCalendar() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(monthNow);
  const [selected, setSelected] = useState<string | null>(null);
  const [unitId, setUnitId] = useState('');
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [saving, setSaving] = useState(false);
  const calendar = useApiQuery<CalendarResponse>(['workforce-calendar', month], `/workforce/calendar?month=${month}`);
  const selectedDay = calendar.data?.days.find((day) => day.date === selected) ?? null;

  async function addMeeting() {
    if (!unitId || !title.trim() || !startsAt) {
      toast.error('Choose a unit, a title, and a date');
      return;
    }
    setSaving(true);
    try {
      await api.post('/workforce/meetings', { serviceUnitId: unitId, title: title.trim(), startsAt: new Date(startsAt).toISOString() });
      setTitle('');
      setStartsAt('');
      await queryClient.invalidateQueries({ queryKey: ['workforce-calendar'] });
      await queryClient.invalidateQueries({ queryKey: ['workforce-alerts'] });
    } catch (error) {
      toast.error(errorText(error, 'The meeting was not saved'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-1 gap-2 max-sm:[&_input]:w-full max-sm:[&_select]:w-full sm:grid-cols-2 sm:items-end lg:flex lg:flex-wrap lg:gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-muted-foreground">Month</span>
          <input className="w-full rounded-md border bg-background px-3 py-2 text-sm" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted-foreground">Unit</span>
          <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={unitId} onChange={(event) => setUnitId(event.target.value)}>
            <option value="">Select a unit</option>
            {(calendar.data?.units ?? []).map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm sm:col-span-2 lg:col-span-1">
          <span className="mb-1 block text-muted-foreground">Meeting</span>
          <input className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted-foreground">Starts</span>
          <input className="w-full rounded-md border bg-background px-3 py-2 text-sm" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
        </label>
        <Button type="button" className="w-full sm:col-span-2 sm:w-auto lg:col-span-1" disabled={saving} onClick={addMeeting}>
          Add meeting
        </Button>
      </div>
      {!calendar.isLoading && (calendar.data?.units ?? []).length === 0 ? (
        <p
          className="mb-3 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          data-testid="workforce-calendar-unassigned-banner"
        >
          No service units are assigned to you for workforce reporting. Ask church admin to assign units under
          Settings → Workforce reporting before adding meetings here.
        </p>
      ) : null}
      <p className="mb-3 text-sm text-muted-foreground">Birthdays are green. Meetings and special occasions are orange.</p>
      {calendar.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /> : null}
      {calendar.error ? <p className="text-sm text-destructive">The calendar could not be loaded.</p> : null}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-7">
        {(calendar.data?.days ?? []).map((day) => (
          <button
            key={day.date}
            type="button"
            className={`min-h-24 rounded-xl border p-2 text-left text-sm ${dayClass(day.items)} ${selected === day.date ? 'ring-2 ring-primary ring-offset-2' : ''}`}
            onClick={() => setSelected(day.date === selected ? null : day.date)}
          >
            <span className="font-medium">{day.date.slice(8)}</span>
            <span className="mt-2 block truncate text-xs">{day.items[0]?.name ?? ''}</span>
          </button>
        ))}
      </div>
      {selectedDay ? (
        <CalendarDayDetailInline
          date={selectedDay.date}
          items={selectedDay.items}
          onClose={() => setSelected(null)}
          titleId="workforce-day-title"
        />
      ) : null}
    </div>
  );
}

export function WorkforceMessages() {
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [recipientId, setRecipientId] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const recipients = useApiQuery<Recipient[]>(['workforce-recipients'], '/workforce/message-recipients');
  const threads = useApiQuery<Thread[]>(['workforce-threads'], '/workforce/threads', { refetchInterval: 15000 });
  const messages = useApiQuery<ChatMessage[]>(
    ['workforce-thread', activeId ?? 'none'],
    `/workforce/threads/${activeId}/messages`,
    { enabled: Boolean(activeId), refetchInterval: 15000 },
  );

  async function openThread() {
    if (!recipientId) return;
    setSending(true);
    try {
      const { data } = await api.post<{ id: string }>('/workforce/threads', { recipientUserId: recipientId });
      setActiveId(data.id);
      await queryClient.invalidateQueries({ queryKey: ['workforce-threads'] });
    } catch (error) {
      toast.error(errorText(error, 'The conversation was not opened'));
    } finally {
      setSending(false);
    }
  }

  async function send() {
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      await api.post(`/workforce/threads/${activeId}/messages`, { body: draft.trim() });
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['workforce-thread', activeId] });
      await queryClient.invalidateQueries({ queryKey: ['workforce-threads'] });
    } catch (error) {
      toast.error(errorText(error, 'The message was not sent'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <div>
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-muted-foreground">Message</span>
          <select className="w-full rounded-md border bg-background px-3 py-2" value={recipientId} onChange={(event) => setRecipientId(event.target.value)}>
            <option value="">Unit admin, church admin, or pastor</option>
            {(recipients.data ?? []).map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} · {person.kind}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" className="mb-4" disabled={sending || !recipientId} onClick={openThread}>
          Open thread
        </Button>
        <div className="space-y-2">
          {(threads.data ?? []).map((thread) => (
            <button
              key={thread.id}
              type="button"
              className={`block w-full rounded-xl border px-3 py-2 text-left text-sm ${activeId === thread.id ? 'border-primary' : 'border-border'}`}
              onClick={() => setActiveId(thread.id)}
            >
              <span className="block font-medium">{thread.personName}</span>
              <span className="block truncate text-muted-foreground">{thread.lastBody || thread.personKind}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl border p-3">
        {messages.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /> : null}
        <div className="mb-3 max-h-80 space-y-2 overflow-auto">
          {(messages.data ?? []).map((message) => (
            <p key={message.id} className={`rounded-lg px-3 py-2 text-sm ${message.mine ? 'bg-primary/10' : 'bg-muted'}`}>
              {message.body}
            </p>
          ))}
        </div>
        <div className="flex gap-2">
          <textarea
            className="min-h-20 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
            value={draft}
            maxLength={4000}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="button" disabled={sending || !activeId} onClick={send}>
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}

export function WorkforceNotifications() {
  const queryClient = useQueryClient();
  const alerts = useApiQuery<AlertRow[]>(['workforce-alerts'], '/workforce/notifications', { refetchInterval: 15000 });
  const rows = useMemo(() => alerts.data ?? [], [alerts.data]);

  async function markRead(id: string) {
    try {
      await api.post(`/workforce/notifications/${id}/read`);
      await queryClient.invalidateQueries({ queryKey: ['workforce-alerts'] });
    } catch (error) {
      toast.error(errorText(error, 'The alert could not be updated'));
    }
  }

  if (alerts.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  if (alerts.error) return <p className="text-sm text-destructive">Alerts could not be loaded.</p>;
  return (
    <ul className="space-y-2">
      {rows.length === 0 ? <li className="text-sm text-muted-foreground">No alerts yet.</li> : null}
      {rows.map((row) => (
        <li key={row.id} className="rounded-xl border px-3 py-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium">{row.title}</p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{row.body}</p>
            </div>
            {row.readAt ? (
              <span className="text-xs text-muted-foreground">Read</span>
            ) : (
              <Button type="button" variant="outline" onClick={() => markRead(row.id)}>
                Mark read
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function WorkforceReplyModal() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const unread = useApiQuery<{ count: number }>(['workforce-unread'], '/workforce/unread-count', {
    refetchInterval: 20000,
  });
  const threads = useApiQuery<Thread[]>(['workforce-threads'], '/workforce/threads', {
    enabled: open,
    refetchInterval: open ? 15000 : false,
  });
  const messages = useApiQuery<ChatMessage[]>(
    ['workforce-thread', activeId ?? 'none'],
    `/workforce/threads/${activeId}/messages`,
    { enabled: open && Boolean(activeId) },
  );

  async function send() {
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      await api.post(`/workforce/threads/${activeId}/messages`, { body: draft.trim() });
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['workforce-thread', activeId] });
      await queryClient.invalidateQueries({ queryKey: ['workforce-threads'] });
    } catch (error) {
      toast.error(errorText(error, 'The reply was not sent'));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        title="Workforce messages"
        aria-label="Workforce messages"
        className="dashboard-msg-launcher relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 sm:h-9 sm:w-9"
        onClick={() => setOpen(true)}
      >
        <MessageSquare className="h-4 w-4 sm:h-[1.125rem] sm:w-[1.125rem]" strokeWidth={2} />
        <UnreadCount count={unread.data?.count ?? 0} />
      </button>
      {open
        ? createPortal(
        <div className={DASHBOARD_MODAL_OVERLAY_CN} onClick={() => setOpen(false)}>
          <div
            className={dashboardModalPanelCn('max-w-2xl border-4 border-primary shadow-2xl')}
            role="dialog"
            aria-modal="true"
            aria-labelledby="workforce-reply-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 id="workforce-reply-title" className="font-display text-lg">
                Workforce messages
              </h2>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
            <div className="grid min-h-0 flex-1 gap-3 overflow-auto p-4 lg:grid-cols-[14rem_1fr]">
              <div className="space-y-2">
                {(threads.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}
                {(threads.data ?? []).map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    className={`block w-full rounded-xl border px-3 py-2 text-left text-sm ${activeId === thread.id ? 'border-primary bg-primary/5' : 'border-border'}`}
                    onClick={() => setActiveId(thread.id)}
                  >
                    <span className="block font-medium">{thread.personName}</span>
                    <span className="block text-xs text-muted-foreground">{thread.personKind}</span>
                  </button>
                ))}
              </div>
              <div>
                <div className="mb-3 max-h-64 space-y-2 overflow-auto">
                  {(messages.data ?? []).map((message) => (
                    <p key={message.id} className={`rounded-lg px-3 py-2 text-sm ${message.mine ? 'bg-primary/10' : 'bg-orange-50'}`}>
                      {message.body}
                    </p>
                  ))}
                </div>
                <div className="flex gap-2">
                  <textarea
                    className="min-h-20 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                    value={draft}
                    maxLength={4000}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <Button type="button" disabled={sending || !activeId} onClick={send}>
                    Reply
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body,
        )
        : null}
    </>
  );
}

function UnreadCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}
