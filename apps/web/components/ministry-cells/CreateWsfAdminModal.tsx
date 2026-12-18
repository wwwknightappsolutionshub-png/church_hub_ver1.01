'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { CreateChurchStaffSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function CreateWsfAdminModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const reset = () => {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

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
      roles: ['WSF_ADMIN'],
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check account details');
      return;
    }
    setBusy(true);
    try {
      await api.post('/church-staff', parsed.data);
      toast.success('WSF Secretary / Admin invited — check email for password setup');
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      handleClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not create WSF admin');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-background p-5 shadow-lg">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">New WSF Secretary / Admin</h2>
            <p className="text-sm text-muted-foreground">Ministry/Cells command centre access.</p>
          </div>
          <button type="button" className="rounded-md p-1 hover:bg-muted" onClick={handleClose}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <form className="space-y-3" onSubmit={(e) => void submit(e)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wsf-admin-first">First name</Label>
              <Input
                id="wsf-admin-first"
                className="mt-1"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="wsf-admin-last">Last name</Label>
              <Input
                id="wsf-admin-last"
                className="mt-1"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label htmlFor="wsf-admin-email">Email</Label>
            <Input
              id="wsf-admin-email"
              type="email"
              className="mt-1"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="wsf-admin-phone">Phone (optional)</Label>
            <Input
              id="wsf-admin-phone"
              type="tel"
              className="mt-1"
              value={phone}
              onChange={(e) => setPhone(filterPhoneTyping(e.target.value))}
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send invite'}
          </Button>
        </form>
      </div>
    </div>
  );
}