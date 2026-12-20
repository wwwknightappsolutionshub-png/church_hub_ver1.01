'use client';

import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import type { AxiosError } from 'axios';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import {
  emailFormatError,
  filterPhoneTyping,
  flexiblePhoneFormatError,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { formatMemberName } from '@/lib/service-unit-utils';
import { Button } from '@/components/ui/button';
import {
  ChurchRosterMemberAutosuggest,
  type RosterMemberHit,
} from '@/components/service-units/ChurchRosterMemberAutosuggest';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDashboardModal } from '@/components/ui/responsive-dashboard-modal';
import { cn } from '@/lib/utils';

type Mode = 'roster' | 'form';
type DeputySlot = 'ASSISTANT' | 'SECRETARY';

interface ChurchMemberOption {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  /** Present when the API omits the address (unit admin roster). */
  hasEmail?: boolean;
  phone?: string | null;
}

interface UnitMemberRow {
  memberId: string;
  unitRole: string;
  leaderId: string | null;
  member: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
  };
}

export function UnitLeadershipModal({
  open,
  onClose,
  unitId,
  variant,
  embedded = false,
  deputiesOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  unitId: string;
  /** Church staff assign volunteer Unit Admin; Unit Admin assigns deputies. */
  variant: 'add-leader' | 'assign-assistants';
  /** Render as inline card (Establishment team page). */
  embedded?: boolean;
  /** Unit admin: Assistant / Secretary only (no new Unit Leader). */
  deputiesOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const { isChurchStaff } = useModuleAccess();
  const active = open || embedded;
  const [mode, setMode] = useState<Mode>('roster');
  const [busy, setBusy] = useState(false);
  const [memberId, setMemberId] = useState('');
  /** Roster autosuggest selection (add-leader); rosterOptions is empty for that variant. */
  const [rosterPick, setRosterPick] = useState<RosterMemberHit | null>(null);
  const [deputySlot, setDeputySlot] = useState<DeputySlot | 'LEADER'>(
    deputiesOnly ? 'ASSISTANT' : 'LEADER',
  );
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  });

  const { data: unitMembers = [] } = useApiQuery<UnitMemberRow[]>(
    ['service-unit-members', unitId],
    `/service-units/${unitId}/members`,
    { enabled: active },
  );

  const takenRoles = useMemo(() => {
    const taken = new Set<'LEADER' | DeputySlot>();
    for (const row of unitMembers) {
      if (row.unitRole === 'UNIT_ADMIN') taken.add('LEADER');
      if (row.unitRole === 'ASSISTANT') taken.add('ASSISTANT');
      if (row.unitRole === 'SECRETARY') taken.add('SECRETARY');
    }
    return taken;
  }, [unitMembers]);

  const excludeLeaderRosterIds = useMemo(
    () =>
      unitMembers.filter((r) => r.unitRole === 'UNIT_ADMIN').map((r) => r.memberId),
    [unitMembers],
  );

  const rosterOptions = useMemo((): ChurchMemberOption[] => {
    if (variant === 'add-leader') {
      return [];
    }
    return unitMembers
      .filter((r) => r.unitRole === 'MEMBER' || (!r.leaderId && r.unitRole !== 'UNIT_ADMIN'))
      .filter((r) => r.unitRole !== 'ASSISTANT' && r.unitRole !== 'SECRETARY' && r.unitRole !== 'UNIT_ADMIN')
      .map((r) => ({
        ...r.member,
        hasEmail: Boolean(r.member.email?.trim()),
      }));
  }, [variant, unitMembers]);

  if (!active) return null;

  const title = variant === 'add-leader' ? 'Add Leader' : 'Assign Assistants';
  const description =
    variant === 'add-leader'
      ? 'Choose who will lead this unit. They receive a welcome email with a link to set their login password.'
      : 'Choose unit members as Assistant and Secretary.';

  const reset = () => {
    setMode('roster');
    setMemberId('');
    setRosterPick(null);
    setDeputySlot(deputiesOnly ? 'ASSISTANT' : 'LEADER');
    setForm({ firstName: '', lastName: '', email: '', phone: '' });
    setBusy(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['service-unit', unitId] });
    queryClient.invalidateQueries({ queryKey: ['service-unit-members', unitId] });
    queryClient.invalidateQueries({ queryKey: ['service-units'] });
    queryClient.invalidateQueries({ queryKey: ['auth-me'] });
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (variant === 'add-leader') {
        if (mode === 'roster' && !memberId) {
          toast.error('Select a church member');
          setBusy(false);
          return;
        }
        if (mode === 'form') {
          if (!form.firstName.trim() || !form.lastName.trim()) {
            toast.error('First name and last name are required');
            setBusy(false);
            return;
          }
          if (!form.email.trim()) {
            toast.error('Email is required so we can send a login invite');
            setBusy(false);
            return;
          }
          const emailErr = emailFormatError(form.email);
          if (emailErr) {
            toast.error(emailErr);
            setBusy(false);
            return;
          }
          const phoneErr = flexiblePhoneFormatError(form.phone);
          if (phoneErr) {
            toast.error(phoneErr);
            setBusy(false);
            return;
          }
        }
        // UX hint only — API enforces invite email before provisioning Unit Leader login.
        if (mode === 'roster' && (deputiesOnly ? false : deputySlot === 'LEADER')) {
          const fromUnitRoster = rosterOptions.find((m) => m.id === memberId);
          const selected = fromUnitRoster ?? (rosterPick?.id === memberId ? rosterPick : null);
          const memberHasEmail =
            Boolean(selected?.email?.trim()) ||
            Boolean(selected?.hasEmail);
          if (!memberHasEmail) {
            toast.error(
              'Selected member needs an email on their profile before they can receive a login invite',
            );
            setBusy(false);
            return;
          }
        }
        if (takenRoles.has(deputySlot)) {
          toast.error('That role is already assigned in this unit');
          setBusy(false);
          return;
        }
        const asLeader = deputiesOnly ? false : deputySlot === 'LEADER';
        const payload =
          mode === 'roster'
            ? {
                memberId,
                isUnitAdmin: asLeader,
                role: asLeader ? 'LEADER' : deputySlot,
                ...(asLeader ? {} : { deputyRole: deputySlot }),
              }
            : {
                firstName: form.firstName.trim(),
                lastName: form.lastName.trim(),
                email: form.email.trim().toLowerCase(),
                phone: parseOptionalFlexiblePhone(form.phone),
                isUnitAdmin: asLeader,
                role: asLeader ? 'LEADER' : deputySlot,
                ...(asLeader ? {} : { deputyRole: deputySlot }),
              };
        await api.post(`/service-units/${unitId}/leaders`, payload);
        toast.success(
          asLeader ? 'Unit Leader assigned — welcome email sent' : 'Leadership role assigned',
        );
      } else {
        if (deputySlot !== 'LEADER' && takenRoles.has(deputySlot)) {
          toast.error('That role is already assigned in this unit');
          setBusy(false);
          return;
        }
        if (!memberId) {
          toast.error('Select a unit member');
          setBusy(false);
          return;
        }
        const asLeader = deputySlot === 'LEADER';
        await api.post(`/service-units/${unitId}/leaders`, {
          memberId,
          isUnitAdmin: asLeader,
          ...(asLeader ? {} : { deputyRole: deputySlot, role: deputySlot }),
          role: asLeader ? 'LEADER' : deputySlot,
        });
        toast.success(
          `${deputySlot === 'ASSISTANT' ? 'Assistant' : 'Secretary'} assigned`,
        );
      }
      invalidate();
      handleClose();
    } catch (err) {
      toast.error(apiErrorMessage(err as AxiosError, 'Could not save leadership'));
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <div
      className={cn(
        'flex w-full flex-col overflow-hidden bg-background',
        embedded
          ? 'max-h-[100dvh] max-w-2xl rounded-xl border border-border shadow-sm'
          : 'max-h-full w-full max-w-lg',
      )}
    >
        <div className="border-b border-border px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <UserPlus className="h-4 w-4" />
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {variant === 'add-leader' ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === 'roster' ? 'default' : 'outline'}
                onClick={() => setMode('roster')}
              >
                From church roster
              </Button>
              {isChurchStaff && !deputiesOnly ? (
                <Button
                  type="button"
                  size="sm"
                  variant={mode === 'form' ? 'default' : 'outline'}
                  onClick={() => setMode('form')}
                >
                  New person
                </Button>
              ) : null}
            </div>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Role</legend>
            {(
              [
                ['LEADER', 'Unit Leader'],
                ['ASSISTANT', 'Asst Leader'],
                ['SECRETARY', 'Secretary'],
              ] as const
            ).map(([slot, label]) => {
              const filled = takenRoles.has(slot);
              const lockedLeader = deputiesOnly && slot === 'LEADER';
              return (
                <label
                  key={slot}
                  className={cn(
                    'flex items-center gap-2 text-sm',
                    (filled || lockedLeader) && 'cursor-not-allowed text-muted-foreground',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={filled || lockedLeader || deputySlot === slot}
                    disabled={filled || lockedLeader}
                    onChange={() => {
                      if (!filled && !lockedLeader) setDeputySlot(slot);
                    }}
                  />
                  <span>
                    {label}
                    {filled ? ' (already assigned)' : ''}
                  </span>
                </label>
              );
            })}
          </fieldset>

          {variant === 'add-leader' && mode === 'roster' ? (
            <ChurchRosterMemberAutosuggest
              id="ul-roster"
              unitId={unitId}
              value={memberId}
              onChange={(id, member) => {
                setMemberId(id);
                setRosterPick(member ?? null);
              }}
              excludeMemberIds={excludeLeaderRosterIds}
              disabled={busy}
              required
            />
          ) : variant === 'assign-assistants' ? (
            <div className="space-y-2">
              <Label htmlFor="ul-roster">Select unit member</Label>
              <Select value={memberId || undefined} onValueChange={setMemberId}>
                <SelectTrigger id="ul-roster" aria-label="Select member">
                  <SelectValue placeholder="Select unit member…" />
                </SelectTrigger>
                <SelectContent
                  position="popper"
                  side="bottom"
                  collisionPadding={16}
                  className="z-[300] max-h-[min(50dvh,280px)]"
                >
                  {rosterOptions.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {formatMemberName(m)}
                      {m.email ? ` (${m.email})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ul-fn">First Name</Label>
                <Input
                  id="ul-fn"
                  value={form.firstName}
                  onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ul-ln">Last Name</Label>
                <Input
                  id="ul-ln"
                  value={form.lastName}
                  onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ul-em">Email</Label>
                <Input
                  id="ul-em"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Required for login invite"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ul-ph">Phone Number</Label>
                <Input
                  id="ul-ph"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="e.g. 07123 456789"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: filterPhoneTyping(e.target.value) }))
                  }
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {!embedded ? (
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className={cn(busy && 'opacity-80')}
          >
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            {deputiesOnly || variant === 'assign-assistants'
              ? 'Assign'
              : 'Assign Unit Leader'}
          </Button>
        </div>
      </div>
  );

  if (embedded) return body;

  return (
    <ResponsiveDashboardModal
      open={open}
      onClose={handleClose}
      panelClassName="max-w-lg"
      aria-label={title}
    >
      {body}
    </ResponsiveDashboardModal>
  );
}
