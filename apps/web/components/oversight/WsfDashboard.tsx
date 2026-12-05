'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BranchWeeklyAttendancePanel } from '@/components/ministry-cells/BranchWeeklyAttendancePanel';
import { CellDeputyAssignPanel } from '@/components/ministry-cells/CellDeputyAssignPanel';
import { LazyCongregantEditorForm } from '@/lib/membership-lazy';

type TeachingRow = {
  id: string;
  title: string;
  description: string | null;
  fileUrl: string | null;
  content: string | null;
  branchId: string | null;
};

type Dashboard = {
  branchId: string;
  branchName: string;
  canAssignLeaders: boolean;
  memberCount: number;
  lastAttendance: { presentCount: number; weekStart: string } | null;
  saturdayReport: 'waiting' | 'pending' | 'submitted';
  teaching: TeachingRow[];
};

type SearchRow = { id: string; name: string; postcode: string };
type FamilyOption = { id: string; name: string };

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-t-2xl bg-background p-4 shadow-xl sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wsf-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="wsf-modal-title" className="font-display text-lg">
            {title}
          </h2>
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function WsfDashboard() {
  const queryClient = useQueryClient();
  const dashboard = useApiQuery<Dashboard>(['wsf-dashboard'], '/ministry-cells/wsf/dashboard');
  const [open, setOpen] = useState<'attendance' | 'incident' | 'teaching' | 'member' | 'leader' | null>(null);
  const [query, setQuery] = useState('');
  const [incident, setIncident] = useState({ title: '', description: '', severity: 'MEDIUM' });
  const [busy, setBusy] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const search = useApiQuery<SearchRow[]>(
    ['wsf-member-search', query],
    `/ministry-cells/wsf/member-search?q=${encodeURIComponent(query)}`,
    { enabled: open === 'member' && query.trim().length >= 2 },
  );
  const families = useApiQuery<FamilyOption[]>(['membership-families'], '/membership/families', {
    enabled: showEditor,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['wsf-dashboard'] });
  const data = dashboard.data;

  async function addExisting(memberId: string) {
    if (!data) return;
    setBusy(true);
    try {
      await api.post(`/ministry-cells/branches/${data.branchId}/members`, { memberId });
      toast.success('Member added to this cell');
      setQuery('');
      refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'This person could not be added'));
    } finally {
      setBusy(false);
    }
  }

  async function submitIncident() {
    if (!data || !incident.title.trim() || !incident.description.trim()) {
      toast.error('Add a title and a description');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/ministry-cells/branches/${data.branchId}/incidents`, incident);
      toast.success('Incidence submitted');
      setIncident({ title: '', description: '', severity: 'MEDIUM' });
      setOpen(null);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'The incidence was not submitted'));
    } finally {
      setBusy(false);
    }
  }

  async function uploadOutline(file: File | undefined) {
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setBusy(true);
    try {
      await api.post('/ministry-cells/wsf/teaching', body);
      toast.success('Teaching outline uploaded');
      refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'The outline was not uploaded'));
    } finally {
      setBusy(false);
    }
  }

  if (dashboard.isLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }
  if (dashboard.error || !data) {
    return <p className="text-sm text-destructive">The WSF dashboard could not be loaded.</p>;
  }

  const last = data.lastAttendance
    ? `${data.lastAttendance.presentCount} · ${new Date(data.lastAttendance.weekStart).toLocaleDateString()}`
    : 'None yet';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Last attendance</p>
          <p className="mt-1 font-display text-2xl">{last}</p>
        </article>
        <article className={`rounded-2xl border p-4 ${data.saturdayReport === 'pending' ? 'border-orange-500 bg-orange-50' : 'bg-card'}`}>
          <p className="text-sm text-muted-foreground">Saturday report</p>
          <p className="mt-1 font-display text-2xl">
            {data.saturdayReport === 'pending' ? 'Pending' : data.saturdayReport === 'submitted' ? 'Submitted' : 'Not due yet'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{data.branchName}</p>
        </article>
        <article className="rounded-2xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Members</p>
          <p className="mt-1 font-display text-2xl">{data.memberCount}</p>
        </article>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen('attendance')}>Submit attendance</Button>
        <Button type="button" variant="outline" onClick={() => setOpen('incident')}>Submit incidence</Button>
        <Button type="button" variant="outline" onClick={() => setOpen('teaching')}>Teaching outline</Button>
        <Button type="button" variant="outline" onClick={() => setOpen('member')}>Add new member</Button>
        {data.canAssignLeaders ? (
          <Button type="button" variant="outline" onClick={() => setOpen('leader')}>Assign new leader</Button>
        ) : null}
      </div>

      {open === 'attendance' ? (
        <Modal title="Submit attendance" onClose={() => setOpen(null)}>
          <BranchWeeklyAttendancePanel branchId={data.branchId} canManage onChanged={refresh} />
        </Modal>
      ) : null}

      {open === 'incident' ? (
        <Modal title="Submit incidence" onClose={() => setOpen(null)}>
          <div className="space-y-3">
            <Label htmlFor="wsf-incident-title">Title</Label>
            <Input id="wsf-incident-title" value={incident.title} maxLength={160} onChange={(event) => setIncident({ ...incident, title: event.target.value })} />
            <Label htmlFor="wsf-incident-body">Description</Label>
            <textarea
              id="wsf-incident-body"
              className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={incident.description}
              maxLength={4000}
              onChange={(event) => setIncident({ ...incident, description: event.target.value })}
            />
            <Label htmlFor="wsf-incident-severity">Severity</Label>
            <select
              id="wsf-incident-severity"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={incident.severity}
              onChange={(event) => setIncident({ ...incident, severity: event.target.value })}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <Button type="button" disabled={busy} onClick={submitIncident}>Submit incidence</Button>
          </div>
        </Modal>
      ) : null}

      {open === 'teaching' ? (
        <Modal title="Teaching outline" onClose={() => setOpen(null)}>
          <ul className="mb-4 space-y-2">
            {data.teaching.length === 0 ? <li className="text-sm text-muted-foreground">No outline yet.</li> : null}
            {data.teaching.map((row) => (
              <li key={row.id} className="rounded-xl border px-3 py-2 text-sm">
                <p className="font-medium">{row.title}</p>
                {row.content ? <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{row.content}</p> : null}
                {row.fileUrl ? (
                  <a className="mt-1 inline-block text-primary underline" href={row.fileUrl} target="_blank" rel="noreferrer">
                    Open file
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
          <Label htmlFor="wsf-outline">Upload a PDF for this cell</Label>
          <input
            id="wsf-outline"
            className="mt-2 block text-sm"
            type="file"
            accept="application/pdf"
            disabled={busy}
            onChange={(event) => uploadOutline(event.target.files?.[0])}
          />
        </Modal>
      ) : null}

      {open === 'member' ? (
        <Modal title="Add new member" onClose={() => { setOpen(null); setShowEditor(false); }}>
          <Label htmlFor="wsf-member-search">Search by name or postcode</Label>
          <Input id="wsf-member-search" className="mt-2" value={query} onChange={(event) => setQuery(event.target.value)} />
          <ul className="my-3 divide-y rounded-xl border">
            {(search.data ?? []).map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium">{row.name}</span>
                  <span className="ml-2 text-muted-foreground">{row.postcode}</span>
                </span>
                <Button type="button" size="sm" disabled={busy} onClick={() => addExisting(row.id)}>
                  Add
                </Button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" onClick={() => setShowEditor(true)}>
            Register a new congregant
          </Button>
          {showEditor ? (
            <div className="mt-4">
              <LazyCongregantEditorForm
                families={(families.data ?? []).map((family) => ({ id: family.id, name: family.name }))}
                createMemberPath={`/ministry-cells/branches/${data.branchId}/members/create`}
                catalogPath="/ministry-cells/registry-catalog"
                defaultCellBranchId={data.branchId}
                lockCellBranch
                dialogTitle="Add congregant to this cell"
                submitLabel="Create and add to this cell"
                onClose={() => setShowEditor(false)}
                onSaved={() => {
                  setShowEditor(false);
                  toast.success('Congregant added to this cell');
                  refresh();
                }}
              />
            </div>
          ) : null}
        </Modal>
      ) : null}

      {open === 'leader' && data.canAssignLeaders ? (
        <Modal title="Assign new leader" onClose={() => setOpen(null)}>
          <CellDeputyAssignPanel scope="branch" scopeId={data.branchId} canAssign />
        </Modal>
      ) : null}
    </div>
  );
}
