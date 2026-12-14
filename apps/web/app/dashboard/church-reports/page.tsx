'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { ReportsInboxPanel } from '@/components/reports/ReportsInboxPanel';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isChurchAdminRole, isPastorRole } from '@/lib/session-role';
import { COMMUNICATIONS_API_PATHS } from '@/lib/app-paths';

export default function ChurchReportsPage() {
  const router = useRouter();
  const { userRoles, isLoading: accessLoading } = useModuleAccess();
  const isAdmin = isChurchAdminRole(userRoles);
  const isPastor = isPastorRole(userRoles);
  const allowed = isAdmin || isPastor;

  useEffect(() => {
    if (!accessLoading && !allowed) {
      router.replace('/dashboard');
    }
  }, [accessLoading, allowed, router]);

  if (accessLoading || !allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const eyebrow = isAdmin ? 'Church leadership' : 'Pastoral leadership';
  const title = isAdmin ? 'Church reports center' : 'Pastor reports inbox';
  const description = isAdmin ? MODULE_DESCRIPTIONS.adminReports : MODULE_DESCRIPTIONS.pastorReports;
  const defaultReplySubject = isAdmin ? 'Re: Church communication' : 'Re: Department report';

  return (
    <ReportsInboxPanel
      queryKey="church-reports"
      inboxPath={COMMUNICATIONS_API_PATHS.churchReports}
      replyPath={COMMUNICATIONS_API_PATHS.churchReportsReply}
      replyFormId="church-reports-reply-form"
      eyebrow={eyebrow}
      title={title}
      description={description}
      defaultReplySubject={defaultReplySubject}
    />
  );
}