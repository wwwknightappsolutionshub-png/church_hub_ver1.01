'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { UpdateCellProvinceSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { filterPhoneTyping, flexiblePhoneFormatError } from '@/lib/contact-validation';
import { cn } from '@/lib/utils';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { CellDeputyAssignPanel } from '@/components/ministry-cells/CellDeputyAssignPanel';
import type { CellProvinceRow } from '@/components/ministry-cells/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormSelect } from '@/components/ui/form-select';
import {
  DashboardOverlayPortal,
  DASHBOARD_OVERLAY_SCROLL_CN,
  dashboardOverlaySheetClassName,
  dashboardSheetPanelClassName,
} from '@/components/ui/dashboard-overlay-portal';

type LeaderCandidate = { id: string; name: string; email: string; phone?: string | null };

export function ProvinceEditPanel({
  province,
  onClose,
  onSaved,
}: {
  province: CellProvinceRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: candidates = [] } = useApiQuery<LeaderCandidate[]>(
    ['ministry-cells', 'provincial-leader-candidates', province.id],
    `/ministry-cells/provincial-leader-candidates?excludeProvinceId=${province.id}`,
  );

  const [name, setName] = useState(province.name);
  const [postcodes, setPostcodes] = useState(province.postcodes.join(', '));
  const [leaderUserId, setLeaderUserId] = useState(province.leader.id);
  const [leaderPhone, setLeaderPhone] = useState(province.leader.phone ?? '');
  const [busy, setBusy] = useState(false);

  const leaderOptions = useMemo(() => {
    const map = new Map<string, LeaderCandidate>();
    map.set(province.leader.id, {
      id: province.leader.id,
      name: province.leader.name,
      email: province.leader.email,
      phone: province.leader.phone,
    });
    for (const c of candidates) map.set(c.id, c);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [candidates, province.leader]);

  useEffect(() => {
    const selected = leaderOptions.find((c) => c.id === leaderUserId);
    if (selected && selected.id !== province.leader.id) {
      setLeaderPhone(selected.phone ?? '');
    }
  }, [leaderUserId, leaderOptions, province.leader.id]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = postcodes
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const phoneErr = flexiblePhoneFormatError(leaderPhone);
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const parsed = UpdateCellProvinceSchema.safeParse({
      name,
      leaderUserId,
      postcodes: list,
      leaderPhone: leaderPhone.trim() || null,
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check the province details');
      return;
    }
    setBusy(true);
    try {
      await api.patch(`/ministry-cells/provinces/${province.id}`, parsed.data);
      toast.success('Province updated');
      onSaved();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Failed to update province');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardOverlayPortal open lockScroll>
      <div className={dashboardOverlaySheetClassName()} onClick={onClose}>
      <div
        className={dashboardSheetPanelClassName('max-w-lg sm:max-h-[min(94vh,40rem)]')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="province-edit-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="province-edit-title" className="text-base font-semibold">
              Edit province
            </h2>
            <p className="text-xs text-muted-foreground">Update province and leader details</p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </Button>
        </div>

        <form
          className={cn('space-y-3 p-4', DASHBOARD_OVERLAY_SCROLL_CN)}
          onSubmit={(e) => void save(e)}
        >
          <div className="space-y-1">
            <Label htmlFor="edit-province-name">Province name</Label>
            <Input
              id="edit-province-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="edit-province-postcodes">Coverage postcodes</Label>
            <Input
              id="edit-province-postcodes"
              value={postcodes}
              onChange={(e) => setPostcodes(e.target.value)}
              placeholder="N1, N2, N3"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="edit-province-leader">Provincial leader</Label>
            <FormSelect
              id="edit-province-leader"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={leaderUserId}
              onChange={(e) => setLeaderUserId(e.target.value)}
              required
            >
              {leaderOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </FormSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="edit-leader-phone">Leader phone</Label>
            <Input
              id="edit-leader-phone"
              type="tel"
              inputMode="tel"
              value={leaderPhone}
              onChange={(e) => setLeaderPhone(filterPhoneTyping(e.target.value))}
              placeholder="e.g. 07123 456789"
            />
            <p className="text-[11px] text-muted-foreground">
              Leader name and email come from their staff account. Phone can be updated here.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Save changes
            </Button>
          </div>
          <div className="border-t border-border pt-4">
            <CellDeputyAssignPanel
              scope="province"
              scopeId={province.id}
              canAssign
              onChanged={onSaved}
            />
          </div>
        </form>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}
