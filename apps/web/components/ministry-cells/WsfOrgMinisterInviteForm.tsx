'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { CreateChurchStaffSchema } from '@church-hub/shared-types';
import type { WsfOrgMinisterRoleName } from '@church-hub/shared-types';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const COPY: Record<
  WsfOrgMinisterRoleName,
  { inviteLabel: string; fieldPrefix: string; cacheKey: string }
> = {
  WSF_PROVINCIAL_MINISTER: {
    inviteLabel: 'Provincial minister',
    fieldPrefix: 'prov-reg',
    cacheKey: 'provincial-leader-candidates',
  },
  WSF_DISTRICT_MINISTER: {
    inviteLabel: 'District minister',
    fieldPrefix: 'dist-reg',
    cacheKey: 'district-minister-candidates',
  },
  WSF_ZONAL_MINISTER: {
    inviteLabel: 'Zonal minister',
    fieldPrefix: 'zone-reg',
    cacheKey: 'zonal-minister-candidates',
  },
};

export function WsfOrgMinisterInviteForm({
  role,
  onCreated,
  onCancel,
}: {
  role: WsfOrgMinisterRoleName;
  onCreated: (userId: string) => void;
  onCancel?: () => void;
}) {
  const copy = COPY[role];
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailErr = emailFormatError(email);
    if (emailErr) {
      toast.error(emailErr);
      return;
    }
    const phoneErr = flexiblePhoneFormatError(phone);
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const parsed = CreateChurchStaffSchema.safeParse({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim().toLowerCase(),
      phone: parseOptionalFlexiblePhone(phone),
      roles: [role],
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check minister details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ id: string }>('/church-staff', parsed.data);
      await queryClient.invalidateQueries({ queryKey: ['ministry-cells', copy.cacheKey] });
      await queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      toast.success(`${copy.inviteLabel} invited — they can set a password from email`);
      if (res.data?.id) onCreated(res.data.id);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || `Could not invite ${copy.inviteLabel.toLowerCase()}`);
    } finally {
      setBusy(false);
    }
  };

  const p = copy.fieldPrefix;

  return (
    <form className="space-y-3 rounded-lg border border-border bg-muted/30 p-3" onSubmit={(e) => void submit(e)}>
      <p className="text-xs text-muted-foreground">
        Invite a new {copy.inviteLabel.toLowerCase()} (login email). They appear in the directory once invited.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${p}-first`}>First name</Label>
          <Input id={`${p}-first`} value={firstName} disabled={busy} onChange={(e) => setFirstName(e.target.value)} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${p}-last`}>Last name</Label>
          <Input id={`${p}-last`} value={lastName} disabled={busy} onChange={(e) => setLastName(e.target.value)} required />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p}-email`}>Email</Label>
        <Input id={`${p}-email`} type="email" value={email} disabled={busy} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p}-phone`}>Phone (optional)</Label>
        <Input
          id={`${p}-phone`}
          type="tel"
          value={phone}
          disabled={busy}
          onChange={(e) => setPhone(filterPhoneTyping(e.target.value))}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Invite & select'}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}