'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function CellMinisterIncidentsSection() {
  const dash = useCellMinisterBranch();
  const [incident, setIncident] = useState({ title: '', description: '', severity: 'MEDIUM' });
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!dash.data?.branchId || !incident.title.trim() || !incident.description.trim()) {
      toast.error('Add a title and description');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/ministry-cells/branches/${dash.data.branchId}/incidents`, incident);
      toast.success('Incidence submitted');
      setIncident({ title: '', description: '', severity: 'MEDIUM' });
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Incidence was not submitted'));
    } finally {
      setBusy(false);
    }
  };

  if (dash.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="max-w-lg space-y-3">
      <Label htmlFor="cm-incident-title">Title</Label>
      <Input
        id="cm-incident-title"
        value={incident.title}
        maxLength={160}
        onChange={(e) => setIncident({ ...incident, title: e.target.value })}
      />
      <Label htmlFor="cm-incident-body">Description</Label>
      <textarea
        id="cm-incident-body"
        className="min-h-28 w-full rounded-md border bg-background px-3 py-2 text-sm"
        value={incident.description}
        maxLength={4000}
        onChange={(e) => setIncident({ ...incident, description: e.target.value })}
      />
      <Label htmlFor="cm-incident-severity">Severity</Label>
      <select
        id="cm-incident-severity"
        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        value={incident.severity}
        onChange={(e) => setIncident({ ...incident, severity: e.target.value })}
      >
        <option value="LOW">Low</option>
        <option value="MEDIUM">Medium</option>
        <option value="HIGH">High</option>
        <option value="CRITICAL">Critical</option>
      </select>
      <Button type="button" disabled={busy} onClick={() => void submit()}>
        Submit incidence
      </Button>
    </div>
  );
}