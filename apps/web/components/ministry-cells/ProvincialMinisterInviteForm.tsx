'use client';

import { WsfOrgMinisterInviteForm } from '@/components/ministry-cells/WsfOrgMinisterInviteForm';

/** @deprecated Prefer `WsfOrgMinisterInviteForm` — kept for existing imports. */
export function ProvincialMinisterInviteForm({
  onCreated,
  onCancel,
}: {
  onCreated: (userId: string) => void;
  onCancel?: () => void;
}) {
  return (
    <WsfOrgMinisterInviteForm role="WSF_PROVINCIAL_MINISTER" onCreated={onCreated} onCancel={onCancel} />
  );
}