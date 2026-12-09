'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, X } from 'lucide-react';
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
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type UnassignedBranch = {
  id: string;
  name: string;
  location: string | null;
  postcode: string | null;
  provinceName: string | null;
};

export function CreateCellMinisterModal({
  open,
  onClose,
  onCreated,
  leaderSelectEnabled = true,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  leaderSelectEnabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [leaderUserId, setLeaderUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regFirst, setRegFirst] = useState('');
  const [regLast, setRegLast] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [contactChecking, setContactChecking] = useState(false);

  const { data: branches = [], isLoading: branchesLoading } = useApiQuery<UnassignedBranch[]>(
    ['ministry-cells', 'unassigned-branches'],
    '/ministry-cells/branches/unassigned',
    { enabled: open },
  );

  useEffect(() => {
    if (!registerOpen) {
      setContactWarnings([]);
      return;
    }
    const emailErr = regEmail.trim() ? emailFormatError(regEmail) : null;
    const phoneNorm = parseOptionalFlexiblePhone(regPhone);
    const t = window.setTimeout(() => {
      void (async () => {
        const params = new URLSearchParams();
        if (regEmail.trim() && !emailErr) {
          params.set('email', regEmail.trim().toLowerCase());
        }
        if (phoneNorm) params.set('phone', phoneNorm);
        if (!params.toString()) {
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
  }, [registerOpen, regEmail, regPhone]);

  if (!open) return null;

  const handleClose = () => {
    setBranchId('');
    setLeaderUserId('');
    setRegisterOpen(false);
    setRegFirst('');
    setRegLast('');
    setRegEmail('');
    setRegPhone('');
    setContactWarnings([]);
    onClose();
  };

  const registerCellMinister = async () => {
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
      toast.error(parsed.error.errors[0]?.message || 'Check minister details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ id: string }>('/church-staff', parsed.data);
      toast.success('Minister invited — finish assignment below');
      queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'cell-minister-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'leader-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      if (res.data?.id) setLeaderUserId(res.data.id);
      setRegisterOpen(false);
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Could not create minister account'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!branchId) {
      toast.error('Select an unassigned cell');
      return;
    }
    if (!leaderUserId) {
      toast.error('Select a cell minister');
      return;
    }
    setBusy(true);
    try {
      await api.patch(`/ministry-cells/branches/${branchId}/assign-minister`, {
        leaderUserId,
      });
      toast.success('Cell minister assigned');
      handleClose();
      onCreated?.();
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Failed to assign cell minister'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[min(85dvh,calc(100dvh-5rem))] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-background shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-cell-minister-title"
        data-testid="add-cell-minister-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="add-cell-minister-title" className="text-base font-semibold">
              Assign cell minister
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose a cell shell from setup, then assign the minister (one cell per minister).
            </p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Close" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <div className="space-y-1">
              <Label htmlFor="cell-min-branch">Unassigned cell</Label>
              {branchesLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              ) : branches.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No unassigned cells. Use <strong>Add new cell</strong> first, then assign a minister here.
                </p>
              ) : (
                <FormSelect
                  id="cell-min-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                >
                  <option value="">Select cell</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.postcode ? ` · ${b.postcode}` : ''}
                    </option>
                  ))}
                </FormSelect>
              )}
            </div>
            <BranchLeaderSelect
              id="cell-minister-leader"
              label="Cell minister"
              value={leaderUserId}
              onChange={setLeaderUserId}
              enabled={leaderSelectEnabled && open}
            />
            {!registerOpen ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 w-full sm:w-auto"
                onClick={() => setRegisterOpen(true)}
              >
                Register new minister (not listed)
              </Button>
            ) : (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium">New church member login</p>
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
                    onClick={() => void registerCellMinister()}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save minister & select'}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRegisterOpen(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="submit"
              className="h-10 min-w-[8rem] flex-1 sm:flex-none"
              disabled={busy || !branches.length}
              data-testid="assign-cell-minister-submit"
            >
              {busy ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-4 w-4 shrink-0" />
              )}
              Assign cell minister
            </Button>
            <Button type="button" variant="ghost" className="h-10" onClick={handleClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}