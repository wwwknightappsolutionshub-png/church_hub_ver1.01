'use client';

import { useQueryClient } from '@tanstack/react-query';
import { FollowUpDetailPanel } from '@/components/follow-up/FollowUpDetailPanel';
import type { FollowUpCard, ProgressAdvancePayload } from '@/components/follow-up/FollowUpPipeline';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useMembershipAccess } from '@/lib/hooks/use-membership-access';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isEstablishmentReadOnly } from '@/lib/establishment-access';
import { usePipelineDefinition } from '@/lib/hooks/use-pipeline-definition';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { useState } from 'react';

export function EstablishmentContactDrawer({
  selectedId,
  onClose,
}: {
  selectedId: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { canManageMembers } = useMembershipAccess();
  const { establishmentAccess } = useModuleAccess();
  const readOnly = isEstablishmentReadOnly(establishmentAccess);
  const isManager = establishmentAccess.mode === 'manager';
  const canAssign = establishmentAccess.canAssign;
  const canMutate = establishmentAccess.canMutate;
  const [advancing, setAdvancing] = useState(false);

  const { pipeline } = usePipelineDefinition({
    enabled: establishmentAccess.mode !== 'none',
  });

  const selectedKey = selectedId ?? '';
  const { data: selectedDetail } = useApiQuery<
    FollowUpCard & { reminders: FollowUpCard['reminders'] }
  >(['follow-up', selectedKey], `/follow-up/${selectedKey}`, { enabled: Boolean(selectedId) });
  const { data: assignees } = useApiQuery(
    ['follow-up-assignees'],
    '/follow-up/assignees',
    { enabled: Boolean(selectedId) && isManager },
  );
  const { data: templates } = useApiQuery(
    ['follow-up-templates'],
    '/follow-up/templates',
    { enabled: Boolean(selectedId) },
  );
  const { data: pastoralNotes } = useApiQuery(
    ['pastoral-notes', selectedKey],
    `/follow-up/${selectedKey}/pastoral-notes`,
    { enabled: Boolean(selectedId) },
  );
  const { data: churchMembers } = useApiQuery(
    ['membership-members-picker'],
    '/membership/members',
    { enabled: Boolean(selectedId) && canManageMembers },
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['follow-up'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-stats'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-calendar'] });
    if (selectedId) {
      queryClient.invalidateQueries({ queryKey: ['follow-up', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['pastoral-notes', selectedId] });
    }
  };

  const advanceStage = async (id: string, payload: ProgressAdvancePayload) => {
    setAdvancing(true);
    try {
      if (payload.discontinueJourney) {
        await api.post(`/follow-up/${id}/discontinue-journey`, {
          whatWasDone: payload.whatWasDone,
          whatNext: payload.whatNext,
          dueAt: payload.dueAt ? new Date(payload.dueAt).toISOString() : null,
        });
        toast.success('Discontinue request sent.');
      } else {
        await api.patch(`/follow-up/${id}/stage`, {
          stage: payload.stage,
          whatWasDone: payload.whatWasDone,
          whatNext: payload.whatNext,
          dueAt: payload.dueAt ? new Date(payload.dueAt).toISOString() : undefined,
        });
        toast.success('Advanced to next stage');
      }
      refresh();
    } catch {
      toast.error('Could not update stage');
      throw new Error('advance failed');
    } finally {
      setAdvancing(false);
    }
  };

  if (!selectedId || !selectedDetail) return null;

  return (
    <FollowUpDetailPanel
      followUp={{
        ...selectedDetail,
        reminders: selectedDetail.reminders ?? [],
      }}
      assignees={assignees ?? []}
      templates={templates ?? []}
      pastoralNotes={pastoralNotes ?? []}
      members={(churchMembers ?? []).map((m: { id: string; firstName: string; lastName: string }) => ({
        id: m.id,
        firstName: m.firstName,
        lastName: m.lastName,
      }))}
      canManageMembers={canManageMembers && !readOnly}
      canAssign={canAssign}
      canMutate={canMutate}
      readOnly={readOnly}
      showStageAudit={isManager}
      pipeline={pipeline}
      onClose={onClose}
      onUpdated={refresh}
      onAdvance={canMutate ? advanceStage : undefined}
      advancing={advancing}
    />
  );
}