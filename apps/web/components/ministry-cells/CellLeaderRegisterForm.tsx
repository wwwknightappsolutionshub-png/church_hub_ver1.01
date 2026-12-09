'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { CreateChurchStaffSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import {
  CONTACT_IDENTITY_EXISTS_MESSAGE,
  checkContactIdentity,
} from '@/lib/contact-identity';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CellLeaderRegisterForm({
  onCreated,
  onCancel,
  submitLabel = 'Save & select person',
}: {
  onCreated: (userId: string) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [regFirst, setRegFirst] = useState('');
  const [regLast, setRegLast] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [contactChecking, setContactChecking] = useState(false);

  useEffect(() => {
    const emailErr = regEmail.trim() ? emailFormatError(regEmail) : null;
    const phoneNorm = parseOptionalFlexiblePhone(regPhone);
    const t = window.setTimeout(() => {
      void (async () => {
        if (!regEmail.trim() && !phoneNorm) {
          setContactWarnings([]);
          return;
        }
        if (regEmail.trim() && emailErr) {
          setContactWarnings([]);
          return;
        }
        setContactChecking(true);
        try {
          const result = await checkContactIdentity({
            email: regEmail.trim() && !emailErr ? regEmail : undefined,
            phone: phoneNorm,
          });
          setContactWarnings(
            result.available ? [] : [result.message ?? CONTACT_IDENTITY_EXISTS_MESSAGE],
          );
        } catch {
          setContactWarnings([]);
        } finally {
          setContactChecking(false);
        }
      })();
    }, 400);
    return () => window.clearTimeout(t);
  }, [regEmail, regPhone]);

  const submit = async () => {
    if (contactWarnings.length > 0) {
      toast.error(contactWarnings[0]);
      return;
    }
    const emailErr = emailFormatError(regEmail);
    if (emailErr) {
      toast.error(emailErr);
      return;
    }
    const phoneErr = flexiblePhoneFormatError(regPhone);
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const parsed = CreateChurchStaffSchema.safeParse({
      firstName: regFirst.trim(),
      lastName: regLast.trim(),
      email: regEmail.trim().toLowerCase(),
      phone: parseOptionalFlexiblePhone(regPhone),
      roles: ['MEMBER'],
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check person details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ id: string }>('/church-staff', parsed.data);
      toast.success('Person invited — they can be assigned below');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'cell-minister-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'deputy-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'leader-candidates'] }),
        queryClient.invalidateQueries({ queryKey: ['church-staff'] }),
      ]);
      if (res.data?.id) onCreated(res.data.id);
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Could not create church login'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <p className="text-xs font-medium text-muted-foreground">New church member login</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          placeholder="First name"
          value={regFirst}
          onChange={(e) => setRegFirst(e.target.value)}
          required
        />
        <Input
          placeholder="Last name"
          value={regLast}
          onChange={(e) => setRegLast(e.target.value)}
          required
        />
        <Input
          type="email"
          placeholder="Email (login invite)"
          className="sm:col-span-2"
          value={regEmail}
          onChange={(e) => setRegEmail(e.target.value)}
          required
        />
        <Input
          type="tel"
          placeholder="Phone"
          className="sm:col-span-2"
          value={regPhone}
          onChange={(e) => setRegPhone(filterPhoneTyping(e.target.value))}
        />
      </div>
      {contactChecking ? (
        <p className="text-xs text-muted-foreground">Checking email and phone…</p>
      ) : null}
      {contactWarnings.map((msg) => (
        <p key={msg} className="text-xs font-medium text-destructive" role="alert">
          {msg}
        </p>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || contactWarnings.length > 0 || contactChecking}
          onClick={() => void submit()}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}