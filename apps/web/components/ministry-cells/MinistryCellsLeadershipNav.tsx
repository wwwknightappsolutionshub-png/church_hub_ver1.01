'use client';

import { usePathname, useRouter } from 'next/navigation';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '@/lib/utils';

const LEADERSHIP_ROUTES = {
  cell: '/dashboard/ministry-cells/ministers',
  provincial: '/dashboard/ministry-cells/ministers/provincial',
  district: '/dashboard/ministry-cells/ministers/district',
  zonal: '/dashboard/ministry-cells/ministers/zonal',
} as const;

export type LeadershipNavKey = keyof typeof LEADERSHIP_ROUTES;

const OPTIONS: { value: LeadershipNavKey; label: string }[] = [
  { value: 'cell', label: 'Cell Min' },
  { value: 'zonal', label: 'Zonal Min' },
  { value: 'district', label: 'District Min' },
  { value: 'provincial', label: 'Provincial Min' },
];

function activeKey(pathname: string): LeadershipNavKey | '' {
  if (pathname.endsWith('/ministers/zonal')) return 'zonal';
  if (pathname.endsWith('/ministers/district')) return 'district';
  if (pathname.endsWith('/ministers/provincial')) return 'provincial';
  if (pathname.includes('/ministers')) return 'cell';
  return '';
}

export function MinistryCellsLeadershipNav({ className }: { className?: string }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const current = activeKey(pathname);

  return (
    <div className="shrink-0">
    <FormSelect
      aria-label="Leaderships"
      className={cn(
        'h-9 min-w-[7.5rem] max-w-[11rem] shrink-0 border-border/80 bg-card font-medium text-foreground shadow-sm',
        className,
      )}
      value={current || ''}
      onChange={(e) => {
        const next = e.target.value as LeadershipNavKey | '';
        if (next && LEADERSHIP_ROUTES[next]) {
          router.push(LEADERSHIP_ROUTES[next]);
        }
      }}
    >
      <option value="" disabled={!!current}>
        Leaderships
      </option>
      {OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </FormSelect>
    </div>
  );
}

export { LEADERSHIP_ROUTES };