'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { LazyCongregantEditorForm } from '@/lib/membership-lazy';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type LookupHit = {
  memberId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phones: string[];
  userId: string | null;
  hasLogin: boolean;
};

export function CellLeaderRegisterForm({
  onCreated,
  onCancel,
  submitLabel = 'Select this person',
}: {
  onCreated: (userId: string) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [hit, setHit] = useState<LookupHit | null>(null);
  const [showEditor, setShowEditor] = useState(false);

  const families = useApiQuery<{ id: string; name: string }[]>(
    ['membership', 'families'],
    '/membership/families',
    { enabled: showEditor },
  );

  const runLookup = async () => {
    const emailErr = lookupEmail.trim() ? emailFormatError(lookupEmail) : null;
    if (emailErr) {
      toast.error(emailErr);
      return;
    }
    const phoneErr = lookupPhone.trim() ? flexiblePhoneFormatError(lookupPhone) : null;
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const phoneNorm = parseOptionalFlexiblePhone(lookupPhone);
    if (!lookupEmail.trim() && !phoneNorm) {
      toast.error('Enter an email or phone to look up');
      return;
    }
    setBusy(true);
    setHit(null);
    try {
      const params = new URLSearchParams();
      if (lookupEmail.trim() && !emailErr) params.set('email', lookupEmail.trim());
      if (phoneNorm) params.set('phone', phoneNorm);
      const res = await api.get<{ found: boolean } & Partial<LookupHit>>(
        `/membership/members/lookup?${params.toString()}`,
      );
      if (res.data.found && res.data.memberId) {
        setHit(res.data as LookupHit);
      } else {
        setShowEditor(true);
      }
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Lookup failed'));
    } finally {
      setBusy(false);
    }
  };

  const selectPerson = async (row: LookupHit) => {
    setBusy(true);
    try {
      let userId = row.userId;
      if (!userId) {
        const prov = await api.post<{ userId: string }>(
          '/ministry-cells/leadership/provision-member-login',
          { memberId: row.memberId },
        );
        userId = prov.data.userId;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'cell-minister-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'deputy-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'leader-candidates'] }),
      ]);
      onCreated(userId);
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Could not prepare login for this person'));
    } finally {
      setBusy(false);
    }
  };

  const onCongregantSaved = async (memberId: string) => {
    setShowEditor(false);
    setBusy(true);
    try {
      const prov = await api.post<{ userId: string }>(
        '/ministry-cells/leadership/provision-member-login',
        { memberId },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'cell-minister-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'deputy-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'leader-candidates'] }),
      ]);
      onCreated(prov.data.userId);
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Person saved but login could not be created — add email on profile'));
    } finally {
      setBusy(false);
    }
  };

  if (showEditor) {
    return (
      <LazyCongregantEditorForm
        families={(families.data ?? []).map((f) => ({ id: f.id, name: f.name }))}
        createMemberPath="/membership/members"
        catalogPath="/membership/registry/catalog"
        dialogTitle="Add congregant"
        submitLabel="Create person"
        onClose={() => {
          setShowEditor(false);
          onCancel?.();
        }}
        onSaved={(id) => void onCongregantSaved(id)}
      />
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <p className="text-xs font-medium text-muted-foreground">Look up by email or phone</p>
      <Input
        type="email"
        placeholder="Email"
        value={lookupEmail}
        onChange={(e) => setLookupEmail(e.target.value)}
      />
      <Input
        type="tel"
        placeholder="Phone (optional if email set)"
        value={lookupPhone}
        onChange={(e) => setLookupPhone(filterPhoneTyping(e.target.value))}
      />
      <LookupActions busy={busy} onCancel={onCancel} onLookup={() => void runLookup()} />
      {hit ? (
        <div className="space-y-2 rounded-md border border-border bg-background p-3 text-sm">
          <p className="font-medium">
            {hit.firstName} {hit.lastName}
          </p>
          {hit.email ? <p className="text-muted-foreground">{hit.email}</p> : null}
          {hit.phones.length > 0 ? (
            <p className="text-xs text-muted-foreground">{hit.phones.join(' · ')}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {hit.hasLogin ? 'Has church login' : 'No login yet — one will be created when you select them'}
          </p>
          <Button type="button" size="sm" disabled={busy} onClick={() => void selectPerson(hit)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : submitLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function LookupActions({
  busy,
  onCancel,
  onLookup,
}: {
  busy: boolean;
  onCancel?: () => void;
  onLookup: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={busy} onClick={onLookup}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Look up'}
      </Button>
      {onCancel ? (
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
    </div>
  );
}