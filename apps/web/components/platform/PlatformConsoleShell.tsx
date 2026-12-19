'use client';

import type { ReactNode } from 'react';
import {
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { cn } from '@/lib/utils';

export function PlatformConsoleShell({
  title,
  description,
  actions,
  children,
  contentClassName,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
}) {
  return (
    <EnterpriseShell>
      <EnterpriseHero
        eyebrow="Church Hub"
        title={title}
        description={description}
        actions={actions}
      />
      <div
        className={cn(
          'mx-auto max-w-[1520px] space-y-5 px-4 py-6 sm:px-6 md:px-8',
          contentClassName,
        )}
      >
        {children}
      </div>
    </EnterpriseShell>
  );
}
