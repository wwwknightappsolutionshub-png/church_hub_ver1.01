'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { CreateChurchStaffSchema } from '@church-hub/shared-types';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ProvincialMinisterInviteForm({
  onCreated,
  onCancel,
}: {
  onCreated: (userId: string) => void;
  onCancel?: () => void;
}) {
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
      roles: ['WSF_PROVINCIAL_MINISTER'],
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check minister details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ id: string }>('/church-staff', parsed.data);
      await queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'provincial-leader-candidates'] });
      await queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      toast.success('Provincial minister invited — they can set a password from email');
      if (res.data?.id) onCreated(res.data.id);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not invite provincial minister');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="space-y-3 rounded-lg border border-border bg-muted/30 p-3" onSubmit={(e) => void submit(e)}>
      <p className="text-xs text-muted-foreground">
        Invite a new provincial minister (login email). They appear in the directory once invited.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="prov-reg-first">First name</Label>
          <Input
            id="prov-reg-first"
            value={firstName}
            disabled={busy}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prov-reg-last">Last name</Label>
          <Input
            id="prov-reg-last"
            value={lastName}
            disabled={busy}
            onChange={(e) => setLastName(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="prov-reg-email">Email</Label>
        <Input
          id="prov-reg-email"
          type="email"
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="prov-reg-phone">Phone (optional)</Label>
        <Input
          id="prov-reg-phone"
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