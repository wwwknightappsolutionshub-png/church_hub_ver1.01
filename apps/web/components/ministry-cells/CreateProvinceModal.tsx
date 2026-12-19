'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { CreateCellProvinceSchema, CreateChurchStaffSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormSelect } from '@/components/ui/form-select';
import {
  DashboardOverlayPortal,
  dashboardModalPanelClassName,
  dashboardOverlayCenterClassName,
} from '@/components/ui/dashboard-overlay-portal';

export function CreateProvinceModal({
  open,
  onClose,
  onCreated,
  title = 'Add New Provincial Minister',
  description = 'Set province coverage and assign the provincial leader.',
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  title?: string;
  description?: string;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [postcodes, setPostcodes] = useState('');
  const [leaderUserId, setLeaderUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regFirst, setRegFirst] = useState('');
  const [regLast, setRegLast] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');

  const { data: candidates = [], refetch: refetchCandidates } = useApiQuery<
    { id: string; name: string; email: string }[]
  >(
    ['ministry-cells', 'provincial-leader-candidates'],
    '/ministry-cells/provincial-leader-candidates',
    { enabled: open },
  );

  const reset = () => {
    setName('');
    setPostcodes('');
    setLeaderUserId('');
    setRegisterOpen(false);
    setRegFirst('');
    setRegLast('');
    setRegEmail('');
    setRegPhone('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const registerProvincialMinister = async () => {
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
      roles: ['WSF_PROVINCIAL_MINISTER'],
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check minister details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ id: string }>('/church-staff', parsed.data);
      toast.success('Provincial minister invited — check email for password setup');
      await refetchCandidates();
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      if (res.data?.id) setLeaderUserId(res.data.id);
      setRegisterOpen(false);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not create provincial minister');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = postcodes
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const parsed = CreateCellProvinceSchema.safeParse({
      name,
      leaderUserId,
      postcodes: list,
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check the province details');
      return;
    }
    setBusy(true);
    try {
      await api.post('/ministry-cells/provinces', parsed.data);
      toast.success('Provincial minister and province saved');
      handleClose();
      onCreated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Failed to create province');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardOverlayPortal open={open} lockScroll>
      <div className={dashboardOverlayCenterClassName('bg-black/40')} onClick={handleClose}>
      <div
        className={dashboardModalPanelClassName()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-province-title"
        data-testid="create-province-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="create-province-title" className="text-base font-semibold">
              {title}
            </h2>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            aria-label="Close"
            onClick={handleClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => void submit(e)}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div className="space-y-1">
            <Label htmlFor="province-name">Name</Label>
            <Input
              id="province-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="North London"
              required
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="province-postcodes">Coverage postcodes</Label>
            <Input
              id="province-postcodes"
              value={postcodes}
              onChange={(e) => setPostcodes(e.target.value)}
              placeholder="N1, N2, N3 (comma-separated)"
              required
            />
            <p className="text-[11px] text-muted-foreground">
              Outward codes or full postcodes. Each code can belong to only one province.
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="province-leader">Provincial leader</Label>
            <FormSelect
              id="province-leader"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={leaderUserId}
              onChange={(e) => setLeaderUserId(e.target.value)}
              required
            >
              <option value="">Select Provincial Minister…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </FormSelect>
            {candidates.length === 0 && !registerOpen ? (
              <div className="space-y-2 rounded-lg border border-dashed border-amber-300/60 bg-amber-50/50 p-3 dark:border-amber-800 dark:bg-amber-950/20">
                <p className="text-[11px] text-amber-900 dark:text-amber-100">
                  No provincial minister yet. Register one below, then finish this form.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() => setRegisterOpen(true)}
                >
                  Register provincial minister
                </Button>
              </div>
            ) : null}
            {registerOpen ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium">New provincial minister</p>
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
                    onChange={(e) => setRegPhone(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void registerProvincialMinister()}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save minister & select'}
                </Button>
              </div>
            ) : null}
          </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="submit"
              className="h-10 min-w-[8rem] flex-1 sm:flex-none"
              disabled={busy || !leaderUserId}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1 h-4 w-4" />
              )}
              Create province
            </Button>
            <Button type="button" variant="ghost" className="h-10" onClick={handleClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}