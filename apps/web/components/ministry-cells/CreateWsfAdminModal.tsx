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
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  DashboardOverlayPortal,
  dashboardModalPanelClassName,
  dashboardOverlayCenterClassName,
} from '@/components/ui/dashboard-overlay-portal';

type Mode = 'directory' | 'invite';

export function CreateWsfAdminModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>('directory');
  const [directoryUserId, setDirectoryUserId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setMode('directory');
    setDirectoryUserId('');
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const submitDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directoryUserId) {
      toast.error('Choose someone from the church directory');
      return;
    }
    setBusy(true);
    try {
      await api.post('/church-staff/wsf-secretary', { userId: directoryUserId });
      toast.success('WSF Secretary assigned — they can open the WSF Command Centre dashboard');
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'context'] });
      handleClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not assign WSF Secretary');
    } finally {
      setBusy(false);
    }
  };

  const submitInvite = async (e: React.FormEvent) => {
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
      toast.success('WSF Secretary invited — check email for password setup');
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'context'] });
      handleClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not create WSF Secretary');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardOverlayPortal open={open} lockScroll>
      <div className={dashboardOverlayCenterClassName('bg-black/40')}>
      <div
        className={dashboardModalPanelClassName('max-w-md overflow-y-auto p-5')}
        role="dialog"
        aria-modal="true"
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">New WSF Secretary / Admin</h2>
            <p className="text-sm text-muted-foreground">Ministry/Cells command centre access.</p>
          </div>
          <button type="button" className="rounded-md p-1 hover:bg-muted" onClick={handleClose}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex rounded-lg border border-border p-0.5 text-sm">
          <button
            type="button"
            className={cn(
              'flex-1 rounded-md px-2 py-1.5 font-medium transition-colors',
              mode === 'directory' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
            )}
            onClick={() => setMode('directory')}
          >
            Church directory
          </button>
          <button
            type="button"
            className={cn(
              'flex-1 rounded-md px-2 py-1.5 font-medium transition-colors',
              mode === 'invite' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
            )}
            onClick={() => setMode('invite')}
          >
            Invite new
          </button>
        </div>

        {mode === 'directory' ? (
          <form className="space-y-3" onSubmit={(e) => void submitDirectory(e)}>
            <p className="text-xs text-muted-foreground">
              Search by name or email (same pool as cell leader assignment). Existing unit roles are
              kept — they can switch workspaces from the top bar.
            </p>
            <BranchLeaderSelect
              id="wsf-secretary-directory"
              label="Person from church directory"
              value={directoryUserId}
              onChange={setDirectoryUserId}
              disabled={busy}
              enabled
            />
            <Button type="submit" className="w-full" disabled={busy || !directoryUserId}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Assign Leader'}
            </Button>
          </form>
        ) : (
          <form className="space-y-3" onSubmit={(e) => void submitInvite(e)}>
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
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Assign Leader'}
            </Button>
          </form>
        )}
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}