'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Shield, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { DashboardModuleShell } from '@/components/layout/DashboardModuleShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  StaffAccountWizard,
  formatRoleLabel,
  staffRoleMeta,
  type ServiceUnitOption,
  type StaffWizardInitial,
} from '@/components/staff/StaffAccountWizard';
import { isLeadPastorRole } from '@/lib/session-role';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

interface LedServiceUnit {
  id: string;
  name: string;
}

interface StaffUser {
  id: string;
  memberId?: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  isActive: boolean;
  roles: { name: string; description: string | null }[];
  serviceUnitIds?: string[];
  ledServiceUnits?: LedServiceUnit[];
  hardDeleteAllowed?: boolean;
  hardDeleteBlockedReason?: string | null;
}

export default function ChurchStaffPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { canManageStaff, isPlatformOperator, isLoading: accessLoading } =
    useModuleAccess();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<StaffWizardInitial | null>(null);

  useEffect(() => {
    if (!accessLoading && (isPlatformOperator || !canManageStaff)) {
      router.replace('/dashboard');
    }
  }, [accessLoading, isPlatformOperator, canManageStaff, router]);

  const { data: staffRaw, isLoading } = useApiQuery<StaffUser[]>(
    ['church-staff'],
    '/church-staff',
    { enabled: canManageStaff && !isPlatformOperator },
  );

  const staff = staffRaw ?? [];
  const staffPagination = useClientListPagination(staff, { pageSize: 25 });
  const staffPage = staffPagination.slice;

  const { data: serviceUnits } = useApiQuery<ServiceUnitOption[]>(
    ['service-units', 'staff-assign'],
    '/service-units',
    { enabled: canManageStaff && !isPlatformOperator && wizardOpen },
  );

  const openCreate = () => {
    setEditing(null);
    setWizardOpen(true);
  };

  const openEdit = (u: StaffUser) => {
    setEditing({
      id: u.id,
      memberId: u.memberId ?? null,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      roles: u.roles.map((r) => r.name),
      // One unit max — if legacy multi-unit data exists, keep the first for edit.
      serviceUnitIds: (u.serviceUnitIds ?? u.ledServiceUnits?.map((x) => x.id) ?? []).slice(
        0,
        1,
      ),
    });
    setWizardOpen(true);
  };

  const closeWizard = () => {
    setWizardOpen(false);
    setEditing(null);
  };

  const saveStaff = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      if (editing?.id) {
        await api.patch(`/church-staff/${editing.id}`, payload);
        toast.success('Staff updated');
      } else {
        const roles = Array.isArray(payload.roles) ? (payload.roles as string[]) : [];
        if (roles.length !== 1 || roles[0] !== 'ASSISTANT_PASTOR') {
          toast.error('Church Officers only creates Assistant Pastor accounts.');
          setBusy(false);
          return;
        }
        const role = roles[0] as 'ASSISTANT_PASTOR';
        await api.post('/church-staff/pastoral-officers', {
          email: payload.email,
          firstName: payload.firstName,
          lastName: payload.lastName,
          phone: payload.phone,
          role,
        });
        toast.success('Staff account created — set-password link emailed');
      }
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      closeWizard();
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const removeOrDeactivateStaff = async (u: StaffUser) => {
    const roleNames = u.roles.map((r) => r.name);
    if (isLeadPastorRole(roleNames)) {
      toast.error(
        'The church pastor account cannot be deleted here. Deactivate the account or transfer pastoral leadership first.',
      );
      return;
    }
    if (u.hardDeleteBlockedReason) {
      const ok = confirm(
        `${u.hardDeleteBlockedReason}\n\nRemove staff access instead? They will lose login and all leadership roles but remain in membership as a congregant. Pastoral records stay intact.`,
      );
      if (!ok) return;
      try {
        await api.patch(`/church-staff/${u.id}`, { isActive: false });
        toast.success('Staff access removed — they remain a congregant in membership');
        queryClient.invalidateQueries({ queryKey: ['church-staff'] });
      } catch (err: unknown) {
        const msg =
          err &&
          typeof err === 'object' &&
          'response' in err &&
          (err as { response?: { data?: { message?: string } } }).response?.data?.message;
        toast.error(typeof msg === 'string' ? msg : 'Could not deactivate account');
      }
      return;
    }
    if (
      !confirm(
        'Permanently delete this staff login? This removes sign-in access and all leadership assignments. They will stay in the membership directory as a congregant. This cannot be undone.',
      )
    ) {
      return;
    }
    try {
      await api.delete(`/church-staff/${u.id}`);
      toast.success('Account deleted');
      queryClient.invalidateQueries({ queryKey: ['church-staff'] });
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'Could not delete account');
    }
  };

  if (accessLoading || !canManageStaff) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <DashboardModuleShell
      eyebrow="Administration"
      title="Church Officers"
      description={MODULE_DESCRIPTIONS.staff}
      actions={
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Add pastoral officer
        </Button>
      }
    >
      {wizardOpen ? (
        <StaffAccountWizard
          mode={editing?.id ? 'edit' : 'create'}
          initial={editing}
          serviceUnits={serviceUnits ?? []}
          saving={busy}
          pastoralOfficersOnly
          onClose={closeWizard}
          onSubmit={saveStaff}
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-4 w-4" />
            Staff accounts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <>
            <ul className="space-y-3 lg:hidden">
              {staffPage.map((u) => {
                const units = u.ledServiceUnits ?? [];
                return (
                  <li
                    key={u.id}
                    className="rounded-xl border border-border bg-card p-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium leading-snug">
                          {u.firstName} {u.lastName}
                          {!u.isActive ? (
                            <Badge variant="secondary" className="ml-2 text-[10px]">
                              inactive
                            </Badge>
                          ) : null}
                        </p>
                        <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                          {u.email}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="outline" onClick={() => openEdit(u)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => removeOrDeactivateStaff(u)}
                          title={
                            u.hardDeleteBlockedReason
                              ? 'Remove staff access (login delete blocked)'
                              : 'Remove staff access and delete login'
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-3 space-y-2 border-t border-border/60 pt-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Access
                        </p>
                        <div className="mt-1 flex flex-col gap-1.5">
                          {u.roles.map((r) => {
                            const meta = staffRoleMeta(r.name);
                            return (
                              <div key={r.name}>
                                <Badge variant="outline" className="text-[10px]">
                                  {formatRoleLabel(r.name)}
                                </Badge>
                                {meta?.description ? (
                                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                                    {meta.description}
                                  </p>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Unit led
                        </p>
                        {units.length ? (
                          <p className="mt-0.5 text-sm font-medium">{units[0].name}</p>
                        ) : (
                          <p className="mt-0.5 text-xs text-muted-foreground">—</p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">Email</th>
                    <th className="pb-2 pr-4">Access</th>
                    <th className="pb-2 pr-4">Unit led</th>
                    <th className="pb-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffPage.map((u) => {
                    const units = u.ledServiceUnits ?? [];
                    return (
                      <tr key={u.id} className="border-b border-border/60">
                        <td className="py-3 pr-4 font-medium">
                          {u.firstName} {u.lastName}
                          {!u.isActive && (
                            <Badge variant="secondary" className="ml-2 text-[10px]">
                              inactive
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs">{u.email}</td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-col gap-1.5">
                            {u.roles.map((r) => {
                              const meta = staffRoleMeta(r.name);
                              return (
                                <div key={r.name} className="min-w-0">
                                  <Badge variant="outline" className="text-[10px]">
                                    {formatRoleLabel(r.name)}
                                  </Badge>
                                  {meta?.description ? (
                                    <p className="mt-0.5 max-w-[16rem] text-[11px] leading-snug text-muted-foreground">
                                      {meta.description}
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          {units.length ? (
                            <div className="space-y-1">
                              <p className="text-sm font-medium">{units[0].name}</p>
                              <p className="text-[11px] text-muted-foreground">
                                Sole unit assignment
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-3">
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => openEdit(u)}>
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              onClick={() => removeOrDeactivateStaff(u)}
                              title={
                                u.hardDeleteBlockedReason
                                  ? 'Remove staff access (login delete blocked)'
                                  : 'Permanently delete'
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!staff.length && (
                <p className="py-6 text-center text-muted-foreground">No staff accounts yet.</p>
              )}
            </div>
            {!staff.length ? (
              <p className="py-6 text-center text-muted-foreground lg:hidden">No staff accounts yet.</p>
            ) : null}
            <ClientListPaginationBar
              idPrefix="church-staff"
              className="pt-2"
              page={staffPagination.page}
              totalPages={staffPagination.totalPages}
              total={staffPagination.total}
              pageSize={staffPagination.pageSize}
              onPage={staffPagination.setPage}
              onPageSizeChange={staffPagination.setPageSize}
            />
            </>
          )}
        </CardContent>
      </Card>
    </DashboardModuleShell>
  );
}
