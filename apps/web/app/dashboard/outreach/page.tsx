'use client';

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, Megaphone, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useOfflineSync } from '@/lib/hooks/use-offline-sync';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { DashboardModuleShell } from '@/components/layout/DashboardModuleShell';
import { OutreachCaptureForm } from '@/components/outreach/OutreachCaptureForm';
import { OutreachImportWizard } from '@/components/outreach/OutreachImportWizard';
import { EvangelistQrPanel } from '@/components/outreach/EvangelistQrPanel';
import { SyncQueuePanel } from '@/components/outreach/SyncQueuePanel';
import { SyncConflictsPanel } from '@/components/outreach/SyncConflictsPanel';
import { OutreachCampaignPanel } from '@/components/outreach/OutreachCampaignPanel';
import { OutreachCommandCentrePanel } from '@/components/outreach/OutreachCommandCentrePanel';
import { OutreachScorecardPanel } from '@/components/outreach/OutreachScorecardPanel';
import { OutreachMapPanel } from '@/components/outreach/OutreachMapPanel';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { useMobileOrTabletViewport } from '@/lib/hooks/use-mobile-or-tablet-viewport';
import { hasOutreachManagerMobileView } from '@/lib/outreach-mobile-access';
import { isChurchLeadershipRole } from '@/lib/session-role';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface OutreachStats {
  total: number;
  today: number;
  welcomeSent: number;
  pendingSync: number;
  qrScans: number;
}

export default function OutreachPage() {
  const queryClient = useQueryClient();
  const access = useModuleAccess();
  const { userRoles } = access;
  const isLeader = isChurchLeadershipRole(userRoles);
  const { isMobileTablet, isNarrow, ready: viewportReady } = useMobileOrTabletViewport();
  const outreachManagerOnMobile = hasOutreachManagerMobileView({
    userRoles: access.userRoles,
    memberRoles: access.memberRoles,
    establishmentAccess: access.establishmentAccess,
    establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
    workforceLeaderUnitIds: access.workforceLeaderUnitIds,
    workforceReportingUnitIds: access.workforceReportingUnitIds,
  });
  const onPhoneOrTabletLayout =
    outreachManagerOnMobile === false &&
    (isMobileTablet || (!viewportReady && isNarrow));
  const mobileCaptureOnly = onPhoneOrTabletLayout;
  const [showImport, setShowImport] = useState(false);
  const [campaignId, setCampaignId] = useState('');
  const [dateFrom] = useState('');
  const [dateTo] = useState('');

  const refreshData = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['outreach'] });
    queryClient.invalidateQueries({ queryKey: ['outreach-stats'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-stats'] });
    queryClient.invalidateQueries({ queryKey: ['outreach-command-centre'] });
    queryClient.invalidateQueries({ queryKey: ['outreach-scorecard'] });
    queryClient.invalidateQueries({ queryKey: ['outreach-map'] });
    queryClient.invalidateQueries({ queryKey: ['outreach-campaigns'] });
  }, [queryClient]);

  const { pendingCount, online, syncing, syncNow } = useOfflineSync(refreshData);

  const { data: stats } = useApiQuery<OutreachStats>(['outreach-stats'], '/outreach/stats', {
    enabled: !mobileCaptureOnly,
  });

  const handleSync = async () => {
    try {
      const result = await syncNow();
      if (result.synced > 0) {
        toast.success(`Synced ${result.synced} capture(s)`);
      } else if (!result.skipped) {
        toast.info('Sync finished — some items may have failed');
      }
      refreshData();
    } catch {
      toast.error('Sync failed — check API connection');
    }
  };

  return (
    <DashboardModuleShell
      eyebrow="Evangelism"
      title="Outreach"
      moduleTourId="outreach"
      description={MODULE_DESCRIPTIONS.outreach}
      badge={mobileCaptureOnly ? null : <Badge variant="success">Offline-ready</Badge>}
      actions={
        mobileCaptureOnly ? null : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={showImport ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowImport((v) => !v)}
            >
              <FileUp className="mr-1.5 h-4 w-4" />
              {showImport ? 'Hide CSV import' : 'Import CSV'}
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/outreach/field">Field mode</Link>
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link href="/dashboard/establishment">Establishment</Link>
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-6">
        {stats && !mobileCaptureOnly && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-violet-200/60 bg-violet-50/40 dark:bg-violet-950/20">
              <CardContent className="flex items-center gap-3 p-4">
                <Megaphone className="h-8 w-8 text-violet-600" />
                <div>
                  <p className="text-2xl font-bold">{stats.total}</p>
                  <p className="text-xs text-muted-foreground">Total contacts</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-sky-200/60 bg-sky-50/40 dark:bg-sky-950/20">
              <CardContent className="flex items-center gap-3 p-4">
                <Users className="h-8 w-8 text-sky-600" />
                <div>
                  <p className="text-2xl font-bold">{stats.today}</p>
                  <p className="text-xs text-muted-foreground">Captured today</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-emerald-200/60 bg-emerald-50/40 dark:bg-emerald-950/20">
              <CardContent className="p-4">
                <p className="text-2xl font-bold">{stats.welcomeSent}</p>
                <p className="text-xs text-muted-foreground">Welcome messages sent</p>
              </CardContent>
            </Card>
            <Card className="border-amber-200/60 bg-amber-50/40 dark:bg-amber-950/20">
              <CardContent className="p-4">
                <p className="text-2xl font-bold">{stats.qrScans}</p>
                <p className="text-xs text-muted-foreground">QR / NFC scans</p>
              </CardContent>
            </Card>
          </div>
        )}

        {showImport && !mobileCaptureOnly && (
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle>Bulk import contacts</CardTitle>
              <CardDescription>
                Upload a CSV with capture-form fields (phone, minister, notes, address). Admins and
                pastors only.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OutreachImportWizard
                onComplete={() => {
                  refreshData();
                }}
              />
            </CardContent>
          </Card>
        )}

        <div className={mobileCaptureOnly ? 'space-y-4' : 'grid gap-6 lg:grid-cols-3'}>
          <div className={mobileCaptureOnly ? 'space-y-4' : 'space-y-6 lg:col-span-2'}>
            <Card className={mobileCaptureOnly ? 'border-0 shadow-none' : 'shadow-sm'} data-tour="outreach-capture">
              {!mobileCaptureOnly ? (
                <CardHeader>
                  <CardTitle>Lead capture</CardTitle>
                  <CardDescription>
                    Add a new guest or contact. They appear as New Contact in Establishment.
                  </CardDescription>
                </CardHeader>
              ) : null}
              <CardContent className={mobileCaptureOnly ? 'px-0 pt-0' : undefined}>
                {mobileCaptureOnly && (pendingCount > 0 || !online) ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs dark:border-amber-900/50 dark:bg-amber-950/30">
                    <span className="text-amber-950 dark:text-amber-100">
                      {!online
                        ? 'Offline — captures queue until you sync.'
                        : `${pendingCount} capture(s) waiting to sync.`}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-8"
                      disabled={!online || syncing}
                      onClick={() => void handleSync()}
                    >
                      {syncing ? 'Syncing…' : 'Sync now'}
                    </Button>
                  </div>
                ) : null}
                <OutreachCaptureForm
                  online={online}
                  onSuccess={refreshData}
                  campaignId={campaignId || undefined}
                  canOverrideDuplicate={isLeader}
                />
              </CardContent>
            </Card>
            {isLeader && !mobileCaptureOnly ? (
              <div className="grid gap-4 xl:grid-cols-2" data-tour="outreach-evangelists">
                <OutreachCommandCentrePanel
                  campaignId={campaignId}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                />
                <OutreachScorecardPanel
                  campaignId={campaignId}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                />
                <div className="xl:col-span-2">
                  <OutreachMapPanel campaignId={campaignId} dateFrom={dateFrom} dateTo={dateTo} />
                </div>
              </div>
            ) : null}
          </div>

          {!mobileCaptureOnly ? (
            <div className="space-y-4">
              {isLeader ? (
                <OutreachCampaignPanel
                  selectedCampaignId={campaignId}
                  onSelectCampaign={setCampaignId}
                  canManage={isLeader}
                />
              ) : null}
              <EvangelistQrPanel />
              <SyncQueuePanel
                online={online}
                pendingCount={pendingCount}
                syncing={syncing}
                onSync={handleSync}
                serverPending={stats?.pendingSync}
              />
              <SyncConflictsPanel />
            </div>
          ) : null}
        </div>
      </div>
    </DashboardModuleShell>
  );
}
