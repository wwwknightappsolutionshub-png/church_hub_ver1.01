'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';

type Person = { id: string; name: string; kind: string };
type Thread = { id: string; personName: string; personKind: string; lastBody: string };
type ChatMessage = { id: string; body: string; mine: boolean };
type Day = { date: string; items: Array<{ name: string; event: string; kind: 'birthday' | 'occasion' | 'meeting' }> };

function monthNow() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function dayClass(items: Day['items']) {
  const birthday = items.some((item) => item.kind === 'birthday');
  const other = items.some((item) => item.kind !== 'birthday');
  if (birthday && other) return 'border-orange-500 bg-emerald-100';
  if (birthday) return 'border-emerald-600 bg-emerald-100';
  if (other) return 'border-orange-500 bg-orange-100';
  return 'border-border bg-background';
}

export function WsfConnect({ replyOnly = false }: { replyOnly?: boolean }) {
  const queryClient = useQueryClient();
  const [recipientId, setRecipientId] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const people = useApiQuery<Person[]>(['wsf-recipients'], '/ministry-cells/wsf/connect/recipients', { enabled: !replyOnly });
  const threads = useApiQuery<Thread[]>(['wsf-threads'], '/ministry-cells/wsf/connect/threads', { refetchInterval: 15000 });
  const messages = useApiQuery<ChatMessage[]>(
    ['wsf-thread', activeId ?? 'none'],
    `/ministry-cells/wsf/connect/threads/${activeId}/messages`,
    { enabled: Boolean(activeId), refetchInterval: 15000 },
  );

  async function openThread() {
    setBusy(true);
    try {
      const { data } = await api.post<{ id: string }>('/ministry-cells/wsf/connect/threads', { recipientUserId: recipientId });
      setActiveId(data.id);
      await queryClient.invalidateQueries({ queryKey: ['wsf-threads'] });
    } catch (error) {
      toast.error(apiErrorMessage(error, 'The conversation was not opened'));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!activeId || !draft.trim()) return;
    setBusy(true);
    try {
      await api.post(`/ministry-cells/wsf/connect/threads/${activeId}/messages`, { body: draft.trim() });
      setDraft('');
      await queryClient.invalidateQueries({ queryKey: ['wsf-thread', activeId] });
    } catch (error) {
      toast.error(apiErrorMessage(error, 'The message was not sent'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <div>
        {replyOnly ? null : <select className="mb-2 w-full rounded-md border bg-background px-3 py-2 text-sm" value={recipientId} onChange={(event) => setRecipientId(event.target.value)}>
          <option value="">Church admin, pastor, provincial leader</option>
          {(people.data ?? []).map((person) => (
            <option key={person.id} value={person.id}>{person.name} · {person.kind}</option>
          ))}
        </select>}
        {replyOnly ? null : <Button type="button" className="mb-3" disabled={busy || !recipientId} onClick={openThread}>Open thread</Button>}
        {(threads.data ?? []).map((thread) => (
          <button key={thread.id} type="button" className="mb-2 block w-full rounded-xl border px-3 py-2 text-left text-sm" onClick={() => setActiveId(thread.id)}>
            <span className="block font-medium">{thread.personName}</span>
            <span className="block truncate text-muted-foreground">{thread.lastBody || thread.personKind}</span>
          </button>
        ))}
      </div>
      <div className="rounded-xl border p-3">
        {(messages.data ?? []).map((message) => (
          <p key={message.id} className={`mb-2 rounded-lg px-3 py-2 text-sm ${message.mine ? 'bg-primary/10' : 'bg-muted'}`}>{message.body}</p>
        ))}
        <div className="mt-3 flex gap-2">
          <textarea className="min-h-20 flex-1 rounded-md border bg-background px-3 py-2 text-sm" value={draft} maxLength={4000} onChange={(event) => setDraft(event.target.value)} />
          <Button type="button" disabled={busy || !activeId} onClick={send}>Send</Button>
        </div>
      </div>
    </div>
  );
}

export function WsfCalendar() {
  const [month, setMonth] = useState(monthNow);
  const [selected, setSelected] = useState<string | null>(null);
  const calendar = useApiQuery<Day[]>(['wsf-calendar', month], `/ministry-cells/wsf/calendar?month=${month}`);
  const day = calendar.data?.find((row) => row.date === selected) ?? null;
  return (
    <div>
      <input className="mb-3 rounded-md border bg-background px-3 py-2 text-sm" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
      <p className="mb-3 text-sm text-muted-foreground">Birthdays are green. Church events are orange.</p>
      {calendar.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {(calendar.data ?? []).map((row) => (
          <button key={row.date} type="button" className={`min-h-24 rounded-xl border p-2 text-left text-sm ${dayClass(row.items)}`} onClick={() => setSelected(row.date)}>
            <span className="font-medium">{row.date.slice(8)}</span>
            <span className="mt-2 block truncate text-xs">{row.items[0]?.name ?? ''}</span>
          </button>
        ))}
      </div>
      {day ? (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={() => setSelected(null)}>
          <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-t-2xl bg-background p-4 sm:rounded-2xl" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg">{day.date}</h2>
              <Button type="button" variant="ghost" onClick={() => setSelected(null)}>Close</Button>
            </div>
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b"><th className="py-2">Name</th><th className="py-2">Event celebrated</th></tr></thead>
              <tbody>
                {day.items.length === 0 ? <tr><td className="py-4 text-muted-foreground" colSpan={2}>Nothing is scheduled on this day.</td></tr> : day.items.map((item, index) => (
                  <tr key={`${item.name}-${index}`} className="border-b"><td className="py-2 pr-3">{item.name}</td><td className="py-2">{item.event}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function WsfInvite() {
  const invite = useApiQuery<{ body: string; scheduledAt: string | null }>(['wsf-invite'], '/ministry-cells/wsf/invite');
  const [body, setBody] = useState('');
  const [sendAt, setSendAt] = useState('');
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (invite.data && !loaded.current) {
      setBody(invite.data.body);
      loaded.current = true;
    }
  }, [invite.data]);
  async function send(now: boolean) {
    setBusy(true);
    try {
      await api.post('/ministry-cells/wsf/invite', { body, sendAt: now ? undefined : sendAt ? new Date(sendAt).toISOString() : undefined });
      toast.success(now || !sendAt ? 'Invitation sent to every member of this cell' : 'Invitation scheduled');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'The invitation was not sent'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-xl space-y-3">
      <p className="text-sm text-muted-foreground">This goes to every member of this cell. Email and the in-app alert are sent. WhatsApp is included when the member has a phone and WhatsApp is connected.</p>
      <textarea className="min-h-40 w-full rounded-md border bg-background px-3 py-2 text-sm" value={body} maxLength={4000} onChange={(event) => setBody(event.target.value)} />
      <label className="block text-sm">
        <span className="mb-1 block text-muted-foreground">Send at</span>
        <input className="rounded-md border bg-background px-3 py-2" type="datetime-local" value={sendAt} onChange={(event) => setSendAt(event.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button type="button" disabled={busy || !body.trim()} onClick={() => send(true)}>Send now</Button>
        <Button type="button" variant="outline" disabled={busy || !body.trim() || !sendAt} onClick={() => send(false)}>Schedule</Button>
      </div>
      {invite.data?.scheduledAt ? <p className="text-sm text-muted-foreground">Scheduled for {new Date(invite.data.scheduledAt).toLocaleString()}.</p> : null}
    </div>
  );
}

export function WsfReplyModal() {
  const access = useApiQuery<{ show: boolean; canAssign: boolean }>(['wsf-reply-access'], '/ministry-cells/wsf/connect/reply-access');
  const unread = useApiQuery<{ count: number }>(['wsf-unread'], '/ministry-cells/wsf/connect/unread-count', {
    enabled: Boolean(access.data?.show),
    refetchInterval: 20000,
  });
  const [open, setOpen] = useState(false);
  const [branchId, setBranchId] = useState('');
  const [userId, setUserId] = useState('');
  const branches = useApiQuery<Array<{ id: string; name: string }>>(['wsf-assign-branches'], '/ministry-cells/branches', { enabled: open && Boolean(access.data?.canAssign) });
  const people = useApiQuery<Array<{ id: string; firstName: string; lastName: string }>>(['wsf-assign-people'], '/ministry-cells/leader-candidates', { enabled: open && Boolean(access.data?.canAssign) });
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  if (!access.data?.show) return null;
  return (
    <>
      <button
        type="button"
        title="WSF messages"
        aria-label="WSF messages"
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white shadow-sm hover:bg-orange-600"
        onClick={() => setOpen(true)}
      >
        <MessageCircle className="h-5 w-5" strokeWidth={2} />
        <UnreadCount count={unread.data?.count ?? 0} />
      </button>
      {open
        ? createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/55 sm:items-center sm:p-4" onClick={() => setOpen(false)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-t-2xl bg-background p-4 sm:rounded-2xl" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg">WSF messages</h2>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
            </div>
            {access.data.canAssign ? (
              <div className="mb-4 flex flex-wrap items-end gap-2">
                <select className="rounded-md border bg-background px-3 py-2 text-sm" value={branchId} onChange={(event) => setBranchId(event.target.value)}>
                  <option value="">Cell</option>
                  {(branches.data ?? []).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
                <select className="rounded-md border bg-background px-3 py-2 text-sm" value={userId} onChange={(event) => setUserId(event.target.value)}>
                  <option value="">Person</option>
                  {(people.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>)}
                </select>
                <Button type="button" disabled={!branchId || !userId} onClick={async () => {
                  try {
                    await api.post(`/ministry-cells/branches/${branchId}/connect-contacts`, { userId });
                    toast.success('Added to this cell’s Connect list');
                  } catch (error) {
                    toast.error(apiErrorMessage(error, 'This person was not added'));
                  }
                }}>Add to Connect</Button>
              </div>
            ) : null}
            <WsfConnect replyOnly />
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
