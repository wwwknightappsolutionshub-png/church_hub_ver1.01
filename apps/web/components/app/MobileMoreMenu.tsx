'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronDown, Lock, X } from 'lucide-react';
import { LogoutButton } from '@/components/app/LogoutButton';
import {
  MEMBER_COMMUNITY_NAV,
  MEMBER_WORK_NAV,
  MOBILE_TAB_HREFS,
  OPEN_MEMBER_NAV,
  OUTREACH_NAV_ITEM,
  withOutreachNavItem,
  type DashboardNavItem,
} from '@/lib/member-nav';
import { cn } from '@/lib/utils';

interface MobileMoreMenuProps {
  open: boolean;
  onClose: () => void;
  memberNav: DashboardNavItem[];
  allMemberNav: DashboardNavItem[];
  staffNav: DashboardNavItem[];
  staffCommunityNav: DashboardNavItem[];
  isChurchStaff: boolean;
  primaryHrefs?: string[];
  /** When true, Community starts collapsed. Defaults to true. */
  communityCollapsedByDefault?: boolean;
}

function ModuleTile({
  item,
  active,
  locked,
  onClose,
}: {
  item: DashboardNavItem;
  active: boolean;
  locked?: boolean;
  onClose: () => void;
}) {
  const Icon = item.icon;
  const className = cn(
    'flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center transition',
    locked && 'opacity-50',
    active && !locked
      ? 'bg-primary/10 text-primary'
      : 'bg-muted/50 text-foreground hover:bg-muted',
  );
  if (locked) {
    return (
      <div className={className} title="Membership required">
        <Lock className="h-4 w-4 shrink-0" />
        <Icon className="h-5 w-5 shrink-0" />
        <span className="text-[10px] font-medium leading-tight">{item.label}</span>
      </div>
    );
  }
  return (
    <Link href={item.href} onClick={onClose} className={className}>
      <Icon className="h-5 w-5 shrink-0" />
      <span className="text-[10px] font-medium leading-tight">{item.label}</span>
    </Link>
  );
}

export function MobileMoreMenu({
  open,
  onClose,
  memberNav,
  allMemberNav,
  staffNav,
  staffCommunityNav,
  isChurchStaff,
  primaryHrefs = [],
  communityCollapsedByDefault = true,
}: MobileMoreMenuProps) {
  const pathname = usePathname();
  const [communityOpen, setCommunityOpen] = useState(!communityCollapsedByDefault);

  useEffect(() => {
    if (!open) return;
    setCommunityOpen(!communityCollapsedByDefault);
  }, [open, communityCollapsedByDefault]);

  if (!open) return null;

  const allowedHrefs = new Set(memberNav.map((m) => m.href));
  const workHrefs = new Set(MEMBER_WORK_NAV.map((m) => m.href));
  const communityHrefs = new Set(MEMBER_COMMUNITY_NAV.map((m) => m.href));

  const moreMemberWork = allMemberNav.filter(
    (item) => workHrefs.has(item.href) && !MOBILE_TAB_HREFS.has(item.href),
  );
  const moreMemberCommunity = allMemberNav.filter(
    (item) => communityHrefs.has(item.href) && !MOBILE_TAB_HREFS.has(item.href),
  );

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const primary = new Set(primaryHrefs);
  const legacyBarItems = [OUTREACH_NAV_ITEM, ...OPEN_MEMBER_NAV.filter((i) => MOBILE_TAB_HREFS.has(i.href))].filter(
    (item) => !primary.has(item.href),
  );

  return (
    <div className="fixed inset-0 z-[60] xl:hidden" role="dialog" aria-modal="true" aria-label="More modules">
      <button
        type="button"
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close menu"
      />
      <div className="app-more-sheet absolute inset-x-0 bottom-0 flex max-h-[min(88dvh,720px)] flex-col overflow-hidden rounded-t-3xl bg-card shadow-elevated">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">All modules</p>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 [-webkit-overflow-scrolling:touch] pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {legacyBarItems.length > 0 ? (
            <>
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Community bar
              </p>
              <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {legacyBarItems.map((item) => (
                  <ModuleTile
                    key={item.href}
                    item={item}
                    active={isActive(item.href)}
                    onClose={onClose}
                  />
                ))}
              </div>
            </>
          ) : null}
          {isChurchStaff && staffNav.length > 0 && (
            <>
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Leadership
              </p>
              <div className="mb-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {withOutreachNavItem(staffNav).map((item) => (
                  <ModuleTile
                    key={item.href}
                    item={item}
                    active={isActive(item.href)}
                    onClose={onClose}
                  />
                ))}
              </div>
            </>
          )}

          {isChurchStaff ? (
            staffCommunityNav.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setCommunityOpen((o) => !o)}
                  className="mb-2 flex w-full items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                  aria-expanded={communityOpen}
                >
                  <span>Community</span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform',
                      communityOpen ? 'rotate-0' : '-rotate-90',
                    )}
                    aria-hidden
                  />
                </button>
                {communityOpen ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {staffCommunityNav.map((item) => (
                      <ModuleTile
                        key={item.href}
                        item={item}
                        active={isActive(item.href)}
                        onClose={onClose}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            )
          ) : (
            <>
              {moreMemberWork.length > 0 ? (
                <div className="mb-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {moreMemberWork.map((item) => (
                    <ModuleTile
                      key={item.href}
                      item={item}
                      active={isActive(item.href)}
                      locked={!allowedHrefs.has(item.href)}
                      onClose={onClose}
                    />
                  ))}
                </div>
              ) : null}
              {moreMemberCommunity.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setCommunityOpen((o) => !o)}
                    className="mb-2 flex w-full items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                    aria-expanded={communityOpen}
                  >
                    <span>Community</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform',
                        communityOpen ? 'rotate-0' : '-rotate-90',
                      )}
                      aria-hidden
                    />
                  </button>
                  {communityOpen ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {moreMemberCommunity.map((item) => (
                        <ModuleTile
                          key={item.href}
                          item={item}
                          active={isActive(item.href)}
                          locked={!allowedHrefs.has(item.href)}
                          onClose={onClose}
                        />
                      ))}
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          )}

          <div className="mt-4 border-t border-border pt-3">
            <LogoutButton variant="menu" />
          </div>
        </div>
      </div>
    </div>
  );
}
