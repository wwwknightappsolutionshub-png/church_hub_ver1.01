'use client';

import { Plus } from 'lucide-react';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { Button } from '@/components/ui/button';

export function EstablishmentModuleHero({
  onNewContact,
  canCreate,
  actions,
}: {
  onNewContact?: () => void;
  canCreate?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <EnterpriseHero
      eyebrow="Discipleship"
      title="Establishment"
      description={MODULE_DESCRIPTIONS.establishment}
      actions={
        actions ??
        (canCreate && onNewContact ? (
          <Button size="sm" onClick={onNewContact}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Contact
          </Button>
        ) : undefined)
      }
    />
  );
}

export function EstablishmentPageFrame({
  children,
  hero,
}: {
  children: React.ReactNode;
  hero?: React.ReactNode;
}) {
  return (
    <EnterpriseShell>
      {hero ?? <EstablishmentModuleHero />}
      {children}
    </EnterpriseShell>
  );
}