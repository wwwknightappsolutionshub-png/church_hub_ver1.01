'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';
import { Label } from '@/components/ui/label';

export function CellMinisterTeachingSection() {
  const dash = useCellMinisterBranch();
  const [busy, setBusy] = useState(false);
  const teaching = dash.data?.teaching ?? [];

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setBusy(true);
    try {
      await api.post('/ministry-cells/wsf/teaching', body);
      toast.success('Teaching outline uploaded');
      await dash.refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Upload failed'));
    } finally {
      setBusy(false);
    }
  };

  if (dash.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {teaching.length === 0 ? (
          <li className="text-sm text-muted-foreground">No outline yet.</li>
        ) : null}
        {teaching.map((row) => (
          <li key={row.id} className="rounded-xl border px-3 py-2 text-sm">
            <p className="font-medium">{row.title}</p>
            {row.content ? (
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{row.content}</p>
            ) : null}
            {row.fileUrl ? (
              <a className="mt-1 inline-block text-primary underline" href={row.fileUrl} target="_blank" rel="noreferrer">
                Open file
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      <Label htmlFor="cm-outline">Upload PDF</Label>
      <input
        id="cm-outline"
        className="mt-2 block text-sm"
        type="file"
        accept="application/pdf"
        disabled={busy}
        onChange={(e) => void upload(e.target.files?.[0])}
      />
    </div>
  );
}