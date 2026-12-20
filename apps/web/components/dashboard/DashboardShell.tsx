'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  MEMBER_NAV,
  OPEN_MEMBER_NAV,
  OUTREACH_NAV_ITEM,
  STAFF_LEADERSHIP_NAV,
  STAFF_COMMUNITY_NAV,
  UNIT_ADMIN_LEADERSHIP_NAV,
  ESTABLISHMENT_UNIT_LEADER_NAV,
  visibleDiscipleshipNav,
  canSeeDiscipleshipMenu,
  applyModuleGrantNav,
  buildVisibleMemberNav,
  buildVisibleMemberCommunityNav,
  buildVisibleMemberWorkNav,
  filterMemberNav,
  filterStaffNav,
  withChopPoolNavBadges,
  type DashboardNavItem,
} from '@/lib/member-nav';
import { isChurchAdminRole, isPastorRole, memberHomePath } from '@/lib/session-role';
import { isEstablishmentVolunteerManager } from '@/lib/establishment-leader';
import { resolveOversightMenu } from '@/lib/oversight-nav';
import { buildMinistryCellsHatOptions, isMinistryCellsHatId } from '@church-hub/shared-types';
import {
  ActiveServiceUnitProvider,
  useActiveServiceUnit,
  volunteerSwitchableUnitIds,
} from '@/lib/active-service-unit';
import { ServiceUnitSwitcher } from '@/components/dashboard/ServiceUnitSwitcher';
import { filterNavByTenantModules, isTenantModuleEnabled } from '@/lib/tenant-modules';
import { getAppRouteTitle, hasModulePageChrome } from '@/lib/app-route-meta';
import { memberInitials } from '@/lib/member-initials';
import { accountAvatarUrl, userDisplayName } from '@/lib/user-display';
import { UserAvatar } from '@/components/app/UserAvatar';
import { LogoutButton } from '@/components/app/LogoutButton';
import { NotificationBell } from '@/components/app/NotificationBell';
import { HelpMeLauncher } from '@/components/help/HelpMeLauncher';
import { WhatsNewBanner } from '@/components/security/WhatsNewBanner';
import { WorkforceReplyModal } from '@/components/oversight/WorkforcePhaseThree';
import { WsfReplyModal } from '@/components/oversight/WsfPhaseFive';
import { MobileTabBar } from '@/components/app/MobileTabBar';
import { MobileMoreMenu } from '@/components/app/MobileMoreMenu';
import {
  Building2,
  BarChart3,
  BookOpen,
  ChevronDown,
  Database,
  FileText,
  Home,
  Layers,
  Mail,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { BrandIcon, BrandMark } from '@/components/brand/BrandMark';
import { SkipToMain } from '@/components/accessibility/SkipToMain';
import { TabStripWheelChain } from '@/components/layout/TabStripWheelChain';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isWsfNavItemActive, type WsfNavItem } from '@/lib/wsf-operations-nav';
import { ModuleChromeProvider, useModuleChrome } from '@/components/layout/ModuleChromeContext';

const platformNavAll: (DashboardNavItem & { permission?: string })[] = [
  { href: '/dashboard/ops', label: 'Overview', icon: Home, exact: true, permission: 'platform.tenants:read' },
  { href: '/dashboard/ops/tenants', label: 'Tenants', icon: Building2, exact: false, permission: 'platform.tenants:read' },
  { href: '/dashboard/ops/modules', label: 'Modules', icon: Layers, exact: false, permission: 'platform.tenants:read' },
  { href: '/dashboard/ops/email-schedules', label: 'Email schedules', icon: Mail, exact: false, permission: 'platform.tenants:read' },
  { href: '/dashboard/ops/team', label: 'Team', icon: Users, exact: false, permission: 'platform.team:read' },
  { href: '/dashboard/ops/inbox', label: 'Messaging', icon: MessageSquare, exact: false, permission: 'platform.messaging:read' },
  { href: '/dashboard/ops/analytics', label: 'Analytics', icon: BarChart3, exact: false, permission: 'platform.analytics:read' },
  { href: '/dashboard/ops/marketing', label: 'Marketing', icon: Mail, exact: false, permission: 'platform.marketing:read' },
  { href: '/dashboard/ops/integrations', label: 'Integrations', icon: Plug, exact: false, permission: 'platform.integrations:read' },
  { href: '/dashboard/ops/content', label: 'Legal & CMS', icon: FileText, exact: false, permission: 'platform.content:read' },
  { href: '/dashboard/ops/blog', label: 'About & blog', icon: BookOpen, exact: false, permission: 'platform.content:read' },
  { href: '/dashboard/ops/privacy', label: 'Privacy', icon: Shield, exact: false, permission: 'platform.privacy:read' },
  { href: '/dashboard/ops/security', label: 'Security Audit', icon: Shield, exact: false, permission: 'platform.privacy:read' },
  { href: '/dashboard/ops/backups', label: 'Backups', icon: Database, exact: false, permission: 'platform.backups:read' },
  { href: '/dashboard/ops/wisdom365', label: 'Wisdom365+', icon: Sparkles, exact: false, permission: 'platform.wisdom365:read' },
];

const SIDEBAR_EXPANDED_KEY = 'churchhub.desktopSidebarExpanded';

function NavLink({
  item,
  pathname,
  onNavigate,
  collapsed,
}: {
  item: DashboardNavItem;
  pathname: string;
  onNavigate?: () => void;
  collapsed?: boolean;
}) {
  const { href, label, icon: Icon, exact } = item;
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const wsfItem = item as WsfNavItem;
  const active = wsfItem.ministryCellsTab
    ? isWsfNavItemActive(wsfItem, pathname, tabParam)
    : exact
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex items-center rounded-lg text-sm transition-colors',
        collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5',
        active
          ? cn(
              'bg-sidebar-accent/20 font-semibold text-white shadow-[inset_0_0_0_1px_hsl(var(--sidebar-accent)/0.45)]',
              'before:absolute before:left-0 before:top-1/2 before:h-6 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-sidebar-accent',
            )
          : 'font-medium text-sidebar-foreground/60 hover:bg-white/8 hover:text-sidebar-foreground',
      )}
    >
      <Icon
        className={cn(
          'h-4 w-4 shrink-0',
          active ? 'text-sidebar-accent' : 'text-sidebar-foreground/55',
        )}
        strokeWidth={active ? 2.5 : 2}
        aria-hidden
      />
      {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
      {!collapsed && (item.navBadge ?? 0) > 0 ? (
        <span className="ml-auto rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
          {item.navBadge}
        </span>
      ) : null}
    </Link>
  );
}

function DiscipleshipToggle({
  collapsed,
  open,
  pathname,
  onToggle,
}: {
  collapsed?: boolean;
  open: boolean;
  pathname: string;
  onToggle: () => void;
}) {
  const active = pathname.startsWith('/dashboard/discipleship');
  return (
    <button
      type="button"
      onClick={onToggle}
      title={collapsed ? 'Discipleship' : undefined}
      aria-label="Discipleship"
      aria-expanded={open}
      className={cn(
        'relative flex w-full items-center rounded-lg text-sm transition-colors',
        collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5',
        active
          ? cn(
              'bg-sidebar-accent/20 font-semibold text-white shadow-[inset_0_0_0_1px_hsl(var(--sidebar-accent)/0.45)]',
              'before:absolute before:left-0 before:top-1/2 before:h-6 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-sidebar-accent',
            )
          : 'font-medium text-sidebar-foreground/60 hover:bg-white/8 hover:text-sidebar-foreground',
      )}
    >
      <BookOpen
        className={cn('h-4 w-4 shrink-0', active ? 'text-sidebar-accent' : 'text-sidebar-foreground/55')}
        strokeWidth={active ? 2.5 : 2}
        aria-hidden
      />
      {!collapsed ? <span className="flex-1 truncate text-left">Discipleship</span> : null}
      {!collapsed ? (
        <ChevronDown
          className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open ? 'rotate-0' : '-rotate-90')}
          aria-hidden
        />
      ) : null}
    </button>
  );
}

function useResolvedOversight(
  pathname: string,
  access: {
    isChurchStaff: boolean;
    isEstablishmentLeader: boolean;
    isCellBranchWorkspaceUser: boolean;
    isWsfCommandCentreUser: boolean;
    workforceLeaderUnitIds: string[];
    otherServiceUnitIds: string[];
    unitAdminUnitIds: string[];
    unitDeputyUnitIds: string[];
    establishmentLeaderUnitIds: string[];
    userRoles?: string[];
  },
) {
  const { staffSidebarMode, activeUnitId, unitsById, allActiveUnits } = useActiveServiceUnit();
  const activeUnitName =
    activeUnitId && unitsById[activeUnitId] ? unitsById[activeUnitId].name : null;
  return useMemo(
    () =>
      resolveOversightMenu({
        pathname,
        ...access,
        activeUnitId,
        activeUnitName,
        staffSidebarMode: access.isChurchStaff ? staffSidebarMode : undefined,
        allActiveUnitCount: allActiveUnits.length,
      }),
    [pathname, access, activeUnitId, activeUnitName, staffSidebarMode, allActiveUnits.length],
  );
}

function DesktopSidebar({
  onNavigate,
  expanded,
  onToggleExpanded,
}: {
  onNavigate?: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const pathname = usePathname();
  const {
    canAccessFollowUp,
    canAccessServiceUnitHub,
    canAccessDepartmentTools,
    canAccessMyProfile,
    canAccessSermonNote,
    canAccessMinistryCells,
    isCellBranchWorkspaceUser,
    canManageStaff,
    userRoles,
    isPlatformOperator,
    hasPlatformPermission,
    isChurchStaff,
    unitAdminUnitIds,
    unitDeputyUnitIds,
    establishmentLeaderUnitIds,
    workforceLeaderUnitIds,
    otherServiceUnitIds,
    isProvincialPastor,
    isWsfCommandCentreUser,
    establishmentAccess,
    churchName,
    user,
    member,
    enabledModules,
    isLoading: accessLoading,
    canAccessChopAttendance,
    canReviewChopPool,
  } = useModuleAccess();

  const moduleGrants = useApiQuery<{ allow: string[]; deny: string[] }>(
    ['module-grants-mine'],
    '/access/module-grants/mine',
    {
      enabled: Boolean(user) && !isPlatformOperator,
      retry: false,
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      refetchInterval: 30_000,
    },
  );

  const chopPoolSummary = useApiQuery<{ pendingCount: number }>(
    ['chop-pool-summary'],
    '/membership/chop-attendance/pool/summary',
    {
      enabled: Boolean(user) && !isPlatformOperator && canReviewChopPool,
      staleTime: 60_000,
      refetchInterval: 60_000,
      retry: false,
    },
  );
  const chopPendingNav = chopPoolSummary.data?.pendingCount ?? 0;
  const chopNavEligible = canAccessChopAttendance || canReviewChopPool;

  const isEstablishmentLeader = isEstablishmentVolunteerManager(
    establishmentAccess,
    isChurchStaff,
    establishmentLeaderUnitIds,
  );
  const oversight = useResolvedOversight(pathname, {
    isChurchStaff,
    isEstablishmentLeader,
    isCellBranchWorkspaceUser,
    isWsfCommandCentreUser,
    workforceLeaderUnitIds,
    otherServiceUnitIds,
    unitAdminUnitIds,
    unitDeputyUnitIds,
    establishmentLeaderUnitIds,
    userRoles,
  });

  const platformNav = useMemo(
    () =>
      platformNavAll.filter(
        (item) => !item.permission || hasPlatformPermission(item.permission),
      ),
    [hasPlatformPermission],
  );

  const memberGateAccess = {
    canAccessFollowUp,
    canAccessServiceUnitHub,
    canAccessDepartmentTools,
    canAccessMyProfile,
    canAccessSermonNote,
    canAccessMinistryCells,
    canAccessChopAttendance: chopNavEligible,
    accessLoading,
  };
  const memberWorkNav = useMemo(
    () =>
      applyModuleGrantNav(buildVisibleMemberWorkNav(memberGateAccess, enabledModules), moduleGrants.data),
    [
      canAccessFollowUp,
      canAccessServiceUnitHub,
      canAccessDepartmentTools,
      canAccessMyProfile,
      canAccessSermonNote,
      canAccessMinistryCells,
      chopNavEligible,
      accessLoading,
      enabledModules,
      moduleGrants.data,
    ],
  );
  const memberCommunityNav = useMemo(
    () =>
      withChopPoolNavBadges(
        applyModuleGrantNav(
          buildVisibleMemberCommunityNav(memberGateAccess, enabledModules),
          moduleGrants.data,
        ),
        chopPendingNav,
      ),
    [
      canAccessFollowUp,
      canAccessServiceUnitHub,
      canAccessDepartmentTools,
      canAccessMyProfile,
      canAccessSermonNote,
      canAccessMinistryCells,
      chopNavEligible,
      accessLoading,
      enabledModules,
      moduleGrants.data,
      chopPendingNav,
    ],
  );
  const isChurchLeadership =
    isChurchAdminRole(userRoles) || isPastorRole(userRoles) || isChurchStaff;
  const isPastor = isPastorRole(userRoles);
  const isChurchAdmin = isChurchAdminRole(userRoles);
  /** Unit Leader / Assistant / Secretary — not full church ADMIN/PASTOR. */
  const isUnitAdminOnly =
    !isChurchStaff &&
    !isEstablishmentLeader &&
    (unitAdminUnitIds.length > 0 || unitDeputyUnitIds.length > 0);
  const useStaffStyleNav =
    isChurchStaff ||
    oversight.mode === 'workforce' ||
    oversight.mode === 'wsf' ||
    oversight.mode === 'wsf-command' ||
    oversight.mode === 'cell-minister' ||
    oversight.mode === 'establishment' ||
    oversight.mode === 'unit-leader' ||
    (oversight.mode === 'passthrough' && (isUnitAdminOnly || isEstablishmentLeader));
  /** Community accordion starts collapsed for staff and members. */
  const [communityOpen, setCommunityOpen] = useState(false);
  const [discipleshipOpen, setDiscipleshipOpen] = useState(false);

  useEffect(() => {
    setDiscipleshipOpen(pathname.startsWith('/dashboard/discipleship'));
  }, [pathname]);

  const staffNav = useMemo(() => {
    const moduleGateAccess = {
      accessLoading,
      canAccessFollowUp,
      canAccessServiceUnitHub,
      canAccessDepartmentTools,
      canAccessMyProfile,
      canAccessSermonNote,
      canAccessMinistryCells,
      canAccessChopAttendance: chopNavEligible,
    };
    const finish = (items: DashboardNavItem[]) => {
      const tenantFiltered = enabledModules
        ? filterNavByTenantModules(items, enabledModules)
        : items;
      const gated = filterMemberNav(tenantFiltered, moduleGateAccess);
      return withChopPoolNavBadges(applyModuleGrantNav(gated, moduleGrants.data), chopPendingNav);
    };
    if (
      oversight.mode === 'workforce' ||
      oversight.mode === 'wsf' ||
      oversight.mode === 'wsf-command' ||
      oversight.mode === 'cell-minister'
    ) {
      return finish(oversight.leadership ?? []);
    }
    if (oversight.mode === 'establishment' || (isEstablishmentLeader && oversight.mode === 'passthrough')) {
      return finish(
        enabledModules
          ? filterNavByTenantModules(ESTABLISHMENT_UNIT_LEADER_NAV, enabledModules)
          : ESTABLISHMENT_UNIT_LEADER_NAV,
      );
    }
    if (oversight.mode === 'unit-leader' || (isUnitAdminOnly && oversight.mode === 'passthrough')) {
      return finish(
        enabledModules
          ? filterNavByTenantModules(UNIT_ADMIN_LEADERSHIP_NAV, enabledModules)
          : UNIT_ADMIN_LEADERSHIP_NAV,
      );
    }
    return finish(
      filterStaffNav(
        STAFF_LEADERSHIP_NAV,
        {
          canManageStaff,
          isChurchLeadership,
          isPastor,
          isChurchAdmin,
        },
        enabledModules,
      ),
    );
  }, [
    oversight,
    isEstablishmentLeader,
    isUnitAdminOnly,
    canManageStaff,
    isChurchLeadership,
    isPastor,
    isChurchAdmin,
    enabledModules,
    moduleGrants.data,
    chopPendingNav,
    accessLoading,
    canAccessFollowUp,
    canAccessServiceUnitHub,
    canAccessDepartmentTools,
    canAccessMyProfile,
    canAccessSermonNote,
    canAccessMinistryCells,
    chopNavEligible,
  ]);
  const discipleshipDenied = (moduleGrants.data?.deny ?? []).some(
    (key) => key === '/dashboard/discipleship' || key.startsWith('/dashboard/discipleship/'),
  );
  const discipleshipNav =
    discipleshipDenied || !isTenantModuleEnabled(enabledModules, 'discipleship')
    ? []
    : visibleDiscipleshipNav(
        (moduleGrants.data?.allow ?? []).some(
          (key) => key === '/dashboard/discipleship' || key.startsWith('/dashboard/discipleship/'),
        ) ||
          canSeeDiscipleshipMenu({
            isChurchStaff,
            isEstablishmentLeader,
            workforceLeaderUnitIds,
            isProvincialPastor,
          }),
        [],
      );
  const staffCommunityNav = useMemo(() => {
    const establishmentCommunity =
      oversight.mode === 'establishment' ||
      (oversight.mode === 'passthrough' && isEstablishmentLeader);
    if (establishmentCommunity) return [];
    const base = applyModuleGrantNav(
      filterStaffNav(
        STAFF_COMMUNITY_NAV,
        {
          canManageStaff,
          isChurchLeadership:
            isChurchLeadership ||
            isUnitAdminOnly ||
            oversight.mode === 'workforce' ||
            oversight.mode === 'wsf' ||
    oversight.mode === 'wsf-command' ||
            oversight.mode === 'cell-minister' ||
            oversight.mode === 'unit-leader',
          isPastor,
          isChurchAdmin,
          canAccessDepartmentTools,
        },
        enabledModules,
      ),
      moduleGrants.data,
    );
    const wrap = (items: DashboardNavItem[]) =>
      withChopPoolNavBadges(items, chopPendingNav);
    if (
      !isUnitAdminOnly &&
      oversight.mode !== 'workforce' &&
      oversight.mode !== 'wsf' &&
      oversight.mode !== 'wsf-command' &&
      oversight.mode !== 'cell-minister' &&
      oversight.mode !== 'unit-leader'
    ) {
      return wrap(base);
    }
    return wrap(base.filter((item) => item.href !== '/dashboard/service-units'));
  }, [
    oversight,
    canManageStaff,
    isChurchLeadership,
    isEstablishmentLeader,
    isUnitAdminOnly,
    isPastor,
    isChurchAdmin,
    canAccessDepartmentTools,
    enabledModules,
    moduleGrants.data,
    chopPendingNav,
  ]);
  const homeHref = isPlatformOperator
    ? '/dashboard/ops'
    : isChurchStaff
      ? '/dashboard'
      : memberHomePath({
          unitAdminUnitIds,
          unitDeputyUnitIds,
          establishmentLeaderUnitIds,
          workforceLeaderUnitIds,
          canAccessFollowUp,
          establishmentMode: establishmentAccess.mode,
          isCellBranchWorkspaceUser,
        });

  const collapsed = !expanded;

  return (
    <>
      <div
        className={cn(
          'flex flex-col border-b border-sidebar-muted',
          collapsed ? 'items-center gap-1 px-1 py-2' : 'h-16 flex-row items-center justify-between gap-2 px-3',
        )}
      >
        <Link
          href={homeHref}
          onClick={onNavigate}
          className={cn('min-w-0', collapsed && 'flex justify-center')}
          title="Church Hub home"
        >
          {collapsed ? (
            <span className="flex h-9 w-9 items-center justify-center">
              <BrandIcon variant="light" className="h-8 w-8" />
            </span>
          ) : (
            <BrandMark variant="light" />
          )}
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-sidebar-foreground/80 hover:bg-sidebar-muted hover:text-sidebar-foreground"
          onClick={onToggleExpanded}
          aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {expanded ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </Button>
      </div>
      <nav className="sidebar-scroll flex-1 space-y-1 overflow-y-auto p-2">
        {isPlatformOperator ? (
          platformNav.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              pathname={pathname}
              onNavigate={onNavigate}
              collapsed={collapsed}
            />
          ))
        ) : useStaffStyleNav ? (
          <>
            {staffNav.length > 0 && (
              <>
                {!collapsed ? (
                  <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/40">
                    Leadership
                  </p>
                ) : null}
                {staffNav
                  .slice(
                    0,
                    (staffNav.findIndex((item) => item.href === '/dashboard/establishment') + 1) ||
                      staffNav.length,
                  )
                  .map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    onNavigate={onNavigate}
                    collapsed={collapsed}
                  />
                ))}
              </>
            )}
            {discipleshipNav.length > 0 && (
              <div>
                <DiscipleshipToggle
                  collapsed={collapsed}
                  open={discipleshipOpen}
                  pathname={pathname}
                  onToggle={() => {
                    if (collapsed) onToggleExpanded();
                    setDiscipleshipOpen((o) => (collapsed ? true : !o));
                    setCommunityOpen(false);
                  }}
                />
                {!collapsed && discipleshipOpen
                  ? discipleshipNav.map((item) => (
                      <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} collapsed={collapsed} />
                    ))
                  : null}
              </div>
            )}
            {staffNav
              .slice(
                (staffNav.findIndex((item) => item.href === '/dashboard/establishment') + 1) ||
                  staffNav.length,
              )
              .map((item) => (
              <NavLink
                key={item.href}
                item={item}
                pathname={pathname}
                onNavigate={onNavigate}
                collapsed={collapsed}
              />
            ))}
            {staffCommunityNav.length > 0 && (
              <div className={cn(!collapsed && 'mt-4')}>
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCommunityOpen((o) => !o);
                      setDiscipleshipOpen(false);
                    }}
                    className="mb-2 flex w-full items-center justify-between px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/40 hover:text-sidebar-foreground/70"
                    aria-expanded={communityOpen}
                  >
                    <span>Community</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 transition-transform',
                        communityOpen ? 'rotate-0' : '-rotate-90',
                      )}
                      aria-hidden
                    />
                  </button>
                ) : null}
                {(collapsed || communityOpen)
                  ? staffCommunityNav.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        pathname={pathname}
                        onNavigate={onNavigate}
                        collapsed={collapsed}
                      />
                    ))
                  : null}
              </div>
            )}
          </>
        ) : (
          <>
            {memberWorkNav.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                pathname={pathname}
                onNavigate={onNavigate}
                collapsed={collapsed}
              />
            ))}
            {discipleshipNav.length > 0 && (
              <div>
                <DiscipleshipToggle
                  collapsed={collapsed}
                  open={discipleshipOpen}
                  pathname={pathname}
                  onToggle={() => {
                    if (collapsed) onToggleExpanded();
                    setDiscipleshipOpen((o) => (collapsed ? true : !o));
                    setCommunityOpen(false);
                  }}
                />
                {!collapsed && discipleshipOpen
                  ? discipleshipNav.map((item) => (
                      <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} collapsed={collapsed} />
                    ))
                  : null}
              </div>
            )}
            {memberCommunityNav.length > 0 && (
              <div className={cn(memberWorkNav.length > 0 && !collapsed && 'mt-4')}>
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCommunityOpen((o) => !o);
                      setDiscipleshipOpen(false);
                    }}
                    className="mb-2 flex w-full items-center justify-between px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/40 hover:text-sidebar-foreground/70"
                    aria-expanded={communityOpen}
                  >
                    <span>Community</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 transition-transform',
                        communityOpen ? 'rotate-0' : '-rotate-90',
                      )}
                      aria-hidden
                    />
                  </button>
                ) : null}
                {(collapsed || communityOpen)
                  ? memberCommunityNav.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        pathname={pathname}
                        onNavigate={onNavigate}
                        collapsed={collapsed}
                      />
                    ))
                  : null}
              </div>
            )}
          </>
        )}
      </nav>
      {!isPlatformOperator && (user || member) && (
        <div
          className={cn(
            'space-y-2 border-t border-sidebar-muted py-3',
            collapsed ? 'px-1' : 'px-3',
          )}
        >
          {!collapsed ? (
            <div className="px-1">
              <p className="truncate text-xs font-medium text-sidebar-foreground">
                {userDisplayName(user, member)}
              </p>
              {churchName && (
                <p className="truncate text-[10px] text-sidebar-foreground/50">{churchName}</p>
              )}
            </div>
          ) : null}
          <LogoutButton variant="sidebar" iconOnly={collapsed} />
        </div>
      )}
      {isPlatformOperator && (
        <div className={cn('border-t border-sidebar-muted', collapsed ? 'p-1' : 'p-3')}>
          <LogoutButton variant="sidebar" iconOnly={collapsed} />
        </div>
      )}
    </>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <ModuleChromeProvider>
      <DashboardShellInner>{children}</DashboardShellInner>
    </ModuleChromeProvider>
  );
}

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const {
    isChurchStaff,
    isPlatformOperator,
    isCellBranchWorkspaceUser,
    isWsfCommandCentreUser,
    canAccessMinistryCells,
    userRoles,
    canUseDashboardUnitSwitcher,
    unitAdminUnitIds,
    unitDeputyUnitIds,
    workforceLeaderUnitIds,
    establishmentLeaderUnitIds,
    otherServiceUnitIds,
  } = useModuleAccess();
  const ministryCellsHats = useMemo(
    () =>
      buildMinistryCellsHatOptions({
        userRoles,
        isWsfCommandCentreUser,
        isCellBranchWorkspaceUser,
        canAccessMinistryCells,
        isChurchStaff,
      }),
    [
      userRoles,
      isWsfCommandCentreUser,
      isCellBranchWorkspaceUser,
      canAccessMinistryCells,
      isChurchStaff,
    ],
  );
  const ministryCellsHatIds = useMemo(
    () => ministryCellsHats.map((hat) => hat.id),
    [ministryCellsHats],
  );
  const volunteerUnitIds = useMemo(
    () =>
      volunteerSwitchableUnitIds({
        unitAdminUnitIds,
        unitDeputyUnitIds,
        workforceLeaderUnitIds,
        establishmentLeaderUnitIds,
        otherServiceUnitIds,
        ministryCellsHatIds,
      }),
    [
      unitAdminUnitIds,
      unitDeputyUnitIds,
      workforceLeaderUnitIds,
      establishmentLeaderUnitIds,
      otherServiceUnitIds,
      ministryCellsHatIds,
    ],
  );
  const scopedServiceUnitIds = useMemo(
    () => volunteerUnitIds.filter((id) => !isMinistryCellsHatId(id)),
    [volunteerUnitIds],
  );
  const unitChoicesQueryEnabled =
    !isPlatformOperator &&
    (isChurchStaff || (canUseDashboardUnitSwitcher && scopedServiceUnitIds.length > 0));
  const unitChoices = useApiQuery<Array<{ id: string; name: string }>>(
    ['unit-switcher'],
    '/service-units/switcher',
    { enabled: unitChoicesQueryEnabled, staleTime: 60_000, retry: false },
  );
  const switcherUnits = useMemo(() => unitChoices.data ?? [], [unitChoices.data]);
  const allowedUnitIds = useMemo(() => {
    if (isChurchStaff) return new Set(switcherUnits.map((unit) => unit.id));
    const apiIds = new Set(switcherUnits.map((unit) => unit.id));
    const allowed = volunteerUnitIds.filter(
      (id) => isMinistryCellsHatId(id) || apiIds.has(id),
    );
    return new Set(allowed);
  }, [switcherUnits, isChurchStaff, volunteerUnitIds]);
  return (
    <ActiveServiceUnitProvider
      isChurchStaff={isChurchStaff}
      units={switcherUnits}
      allowedUnitIds={allowedUnitIds}
      ministryCellsHats={ministryCellsHats}
    >
      <DashboardShellFrame>{children}</DashboardShellFrame>
    </ActiveServiceUnitProvider>
  );
}

function DashboardShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  /** Desktop nav starts collapsed; user can expand via the panel icon. */
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const { stickyModuleTitle } = useModuleChrome();
  const {
    canAccessFollowUp,
    canAccessServiceUnitHub,
    canAccessDepartmentTools,
    canAccessMyProfile,
    canAccessSermonNote,
    canAccessMinistryCells,
    isCellBranchWorkspaceUser,
    canManageStaff,
    userRoles,
    isPlatformOperator,
    isChurchStaff,
    unitAdminUnitIds,
    unitDeputyUnitIds,
    establishmentLeaderUnitIds,
    workforceLeaderUnitIds,
    otherServiceUnitIds,
    isProvincialPastor,
    isWsfCommandCentreUser,
    establishmentAccess,
    churchName,
    user,
    member,
    enabledModules,
    isLoading: accessLoading,
    canAccessChopAttendance,
    canReviewChopPool,
  } = useModuleAccess();

  const moduleGrants = useApiQuery<{ allow: string[]; deny: string[] }>(
    ['module-grants-mine'],
    '/access/module-grants/mine',
    {
      enabled: Boolean(user) && !isPlatformOperator,
      retry: false,
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      refetchInterval: 30_000,
    },
  );

  const chopPoolSummary = useApiQuery<{ pendingCount: number }>(
    ['chop-pool-summary'],
    '/membership/chop-attendance/pool/summary',
    {
      enabled: Boolean(user) && !isPlatformOperator && canReviewChopPool,
      staleTime: 60_000,
      refetchInterval: 60_000,
      retry: false,
    },
  );
  const chopPendingNav = chopPoolSummary.data?.pendingCount ?? 0;
  const chopNavEligible = canAccessChopAttendance || canReviewChopPool;

  const isEstablishmentLeader = isEstablishmentVolunteerManager(
    establishmentAccess,
    isChurchStaff,
    establishmentLeaderUnitIds,
  );
  const oversight = useResolvedOversight(pathname, {
    isChurchStaff,
    isEstablishmentLeader,
    isCellBranchWorkspaceUser,
    isWsfCommandCentreUser,
    workforceLeaderUnitIds,
    otherServiceUnitIds,
    unitAdminUnitIds,
    unitDeputyUnitIds,
    establishmentLeaderUnitIds,
    userRoles,
  });

  const ministryCellsHats = useMemo(
    () =>
      buildMinistryCellsHatOptions({
        userRoles,
        isWsfCommandCentreUser,
        isCellBranchWorkspaceUser,
        canAccessMinistryCells,
        isChurchStaff,
      }),
    [
      userRoles,
      isWsfCommandCentreUser,
      isCellBranchWorkspaceUser,
      canAccessMinistryCells,
      isChurchStaff,
    ],
  );

  const memberNav = useMemo(
    () =>
      withChopPoolNavBadges(
        applyModuleGrantNav(
          buildVisibleMemberNav(
            {
              canAccessFollowUp,
              canAccessServiceUnitHub,
              canAccessDepartmentTools,
              canAccessMyProfile,
              canAccessSermonNote,
              canAccessMinistryCells,
              canAccessChopAttendance: chopNavEligible,
              accessLoading,
            },
            enabledModules,
          ),
          moduleGrants.data,
        ),
        chopPendingNav,
      ),
    [
      canAccessFollowUp,
      canAccessServiceUnitHub,
      canAccessDepartmentTools,
      canAccessMyProfile,
      canAccessSermonNote,
      canAccessMinistryCells,
      chopNavEligible,
      accessLoading,
      enabledModules,
      moduleGrants.data,
      chopPendingNav,
    ],
  );
  const isChurchLeadership =
    isChurchAdminRole(userRoles) || isPastorRole(userRoles) || isChurchStaff;
  const isPastor = isPastorRole(userRoles);
  const isChurchAdmin = isChurchAdminRole(userRoles);
  const isUnitAdminOnly =
    !isChurchStaff &&
    !isEstablishmentLeader &&
    (unitAdminUnitIds.length > 0 || unitDeputyUnitIds.length > 0);
  const useStaffStyleNav =
    isChurchStaff ||
    oversight.mode === 'workforce' ||
    oversight.mode === 'wsf' ||
    oversight.mode === 'wsf-command' ||
    oversight.mode === 'cell-minister' ||
    oversight.mode === 'establishment' ||
    oversight.mode === 'unit-leader' ||
    (oversight.mode === 'passthrough' && (isUnitAdminOnly || isEstablishmentLeader));
  const staffNav = useMemo(() => {
    const moduleGateAccess = {
      accessLoading,
      canAccessFollowUp,
      canAccessServiceUnitHub,
      canAccessDepartmentTools,
      canAccessMyProfile,
      canAccessSermonNote,
      canAccessMinistryCells,
      canAccessChopAttendance: chopNavEligible,
    };
    const finish = (items: DashboardNavItem[]) => {
      const tenantFiltered = enabledModules
        ? filterNavByTenantModules(items, enabledModules)
        : items;
      const gated = filterMemberNav(tenantFiltered, moduleGateAccess);
      return withChopPoolNavBadges(applyModuleGrantNav(gated, moduleGrants.data), chopPendingNav);
    };
    if (
      oversight.mode === 'workforce' ||
      oversight.mode === 'wsf' ||
      oversight.mode === 'wsf-command' ||
      oversight.mode === 'cell-minister'
    ) {
      return finish(oversight.leadership ?? []);
    }
    if (oversight.mode === 'establishment' || (isEstablishmentLeader && oversight.mode === 'passthrough')) {
      return finish(
        enabledModules
          ? filterNavByTenantModules(ESTABLISHMENT_UNIT_LEADER_NAV, enabledModules)
          : ESTABLISHMENT_UNIT_LEADER_NAV,
      );
    }
    if (oversight.mode === 'unit-leader' || (isUnitAdminOnly && oversight.mode === 'passthrough')) {
      return finish(
        enabledModules
          ? filterNavByTenantModules(UNIT_ADMIN_LEADERSHIP_NAV, enabledModules)
          : UNIT_ADMIN_LEADERSHIP_NAV,
      );
    }
    return finish(
      filterStaffNav(
        STAFF_LEADERSHIP_NAV,
        {
          canManageStaff,
          isChurchLeadership,
          isPastor,
          isChurchAdmin,
        },
        enabledModules,
      ),
    );
  }, [
    oversight,
    isEstablishmentLeader,
    isUnitAdminOnly,
    canManageStaff,
    isChurchLeadership,
    isPastor,
    isChurchAdmin,
    enabledModules,
    moduleGrants.data,
    chopPendingNav,
    accessLoading,
    canAccessFollowUp,
    canAccessServiceUnitHub,
    canAccessDepartmentTools,
    canAccessMyProfile,
    canAccessSermonNote,
    canAccessMinistryCells,
    chopNavEligible,
  ]);
  const discipleshipDenied = (moduleGrants.data?.deny ?? []).some(
    (key) => key === '/dashboard/discipleship' || key.startsWith('/dashboard/discipleship/'),
  );
  const discipleshipNav =
    discipleshipDenied || !isTenantModuleEnabled(enabledModules, 'discipleship')
    ? []
    : visibleDiscipleshipNav(
        (moduleGrants.data?.allow ?? []).some(
          (key) => key === '/dashboard/discipleship' || key.startsWith('/dashboard/discipleship/'),
        ) ||
          canSeeDiscipleshipMenu({
            isChurchStaff,
            isEstablishmentLeader,
            workforceLeaderUnitIds,
            isProvincialPastor,
          }),
        [],
      );
  const staffCommunityNav = useMemo(() => {
    const establishmentCommunity =
      oversight.mode === 'establishment' ||
      (oversight.mode === 'passthrough' && isEstablishmentLeader);
    if (establishmentCommunity) return [];
    const base = applyModuleGrantNav(
      filterStaffNav(
        STAFF_COMMUNITY_NAV,
        {
          canManageStaff,
          isChurchLeadership:
            isChurchLeadership ||
            isUnitAdminOnly ||
            oversight.mode === 'workforce' ||
            oversight.mode === 'wsf' ||
    oversight.mode === 'wsf-command' ||
            oversight.mode === 'cell-minister' ||
            oversight.mode === 'unit-leader',
          isPastor,
          isChurchAdmin,
          canAccessDepartmentTools,
        },
        enabledModules,
      ),
      moduleGrants.data,
    );
    const wrap = (items: DashboardNavItem[]) =>
      withChopPoolNavBadges(items, chopPendingNav);
    if (
      !isUnitAdminOnly &&
      oversight.mode !== 'workforce' &&
      oversight.mode !== 'wsf' &&
      oversight.mode !== 'wsf-command' &&
      oversight.mode !== 'cell-minister' &&
      oversight.mode !== 'unit-leader'
    ) {
      return wrap(base);
    }
    return wrap(base.filter((item) => item.href !== '/dashboard/service-units'));
  }, [
    oversight,
    canManageStaff,
    isChurchLeadership,
    isEstablishmentLeader,
    isUnitAdminOnly,
    isPastor,
    isChurchAdmin,
    canAccessDepartmentTools,
    enabledModules,
    moduleGrants.data,
    chopPendingNav,
  ]);

  const displayName = userDisplayName(user, member);
  const initials = memberInitials(displayName);
  const avatarUrl = accountAvatarUrl(user, member);
  const avatarUser = user
    ? { ...user, avatarUrl: avatarUrl ?? user.avatarUrl }
    : member
      ? {
          firstName: member.firstName,
          lastName: member.lastName,
          nickname: member.nickname,
          avatarUrl,
        }
      : null;
  const pageTitle = getAppRouteTitle(pathname);
  const hasModuleHero = hasModulePageChrome(pathname);
  const showMobileApp = !isPlatformOperator;
  const showMobilePageTitle = showMobileApp && pageTitle && !hasModuleHero;
  const mobilePrimaryNav = useMemo(
    () => (useStaffStyleNav ? [...staffNav, ...discipleshipNav] : memberNav).slice(0, 4),
    [useStaffStyleNav, staffNav, discipleshipNav, memberNav],
  );
  const mobileOverflowHrefs = useMemo(() => {
    const primary = new Set(mobilePrimaryNav.map((item) => item.href));
    const pool = useStaffStyleNav
      ? [...staffNav, ...discipleshipNav, ...staffCommunityNav, OUTREACH_NAV_ITEM, ...OPEN_MEMBER_NAV]
      : memberNav;
    return [...new Set(pool.map((item) => item.href))].filter((href) => !primary.has(href));
  }, [mobilePrimaryNav, useStaffStyleNav, staffNav, discipleshipNav, staffCommunityNav, memberNav]);
  const homeHref = isPlatformOperator
    ? '/dashboard/ops'
    : isChurchStaff
      ? '/dashboard'
      : memberHomePath({
          unitAdminUnitIds,
          unitDeputyUnitIds,
          establishmentLeaderUnitIds,
          workforceLeaderUnitIds,
          canAccessFollowUp,
          establishmentMode: establishmentAccess.mode,
          isCellBranchWorkspaceUser,
        });

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_EXPANDED_KEY, '0');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleSidebarExpanded = () => {
    setSidebarExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_EXPANDED_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  return (
    <div className="app-root min-h-[100dvh] bg-[hsl(var(--muted))]">
      <div className="app-frame relative mx-auto flex min-h-[100dvh] w-full max-w-[100%] flex-col bg-background xl:max-w-none">
        {/* Desktop sidebar — collapsed by default (icon rail) */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 hidden max-w-64 flex-col overflow-hidden bg-sidebar transition-[width] duration-200 xl:flex',
            sidebarExpanded ? 'w-64' : 'w-16',
          )}
        >
          <DesktopSidebar
            expanded={sidebarExpanded}
            onToggleExpanded={toggleSidebarExpanded}
          />
        </aside>

        <div
          className={cn(
            'relative flex h-[100dvh] max-h-[100dvh] min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-[padding] duration-200',
            sidebarExpanded ? 'xl:pl-64' : 'xl:pl-16',
          )}
        >
          {/* Mobile / tablet app header */}
          <header
            className={cn(
              'app-top-bar sticky top-0 z-40 shrink-0 border-b border-border/80 bg-card/90 px-2 pb-2 pt-[calc(0.375rem+env(safe-area-inset-top))] backdrop-blur-xl sm:px-3 xl:flex xl:min-h-14 xl:items-center xl:px-4 xl:pb-2 xl:pt-2',
              hasModuleHero &&
                'xl:absolute xl:inset-x-0 xl:top-0 xl:z-50 xl:border-b-0 xl:bg-transparent xl:shadow-none xl:backdrop-blur-none',
            )}
          >
            <div
              className={cn(
                'flex w-full min-w-0 items-center gap-1.5 sm:gap-2 xl:min-h-[2.5rem]',
                hasModuleHero &&
                  'xl:justify-end xl:[&_button]:border-white/20 xl:[&_button]:text-white xl:[&_button:hover]:bg-white/10 xl:[&_a]:ring-white/30',
              )}
            >
              {isPlatformOperator ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 xl:hidden"
                  aria-label="Open platform menu"
                  onClick={() => setPlatformMenuOpen(true)}
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </Button>
              ) : null}
              <Link
                href={homeHref}
                className="shrink-0 xl:hidden"
                aria-label="Church Hub home"
                title="Church Hub"
              >
                <BrandIcon variant="dark" className="h-7 w-7 sm:h-8 sm:w-8" />
              </Link>
              {showMobileApp ? (
                <div className="min-w-0 flex-1 overflow-hidden xl:max-w-none">
                  <p
                    className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                    title={stickyModuleTitle ?? churchName ?? 'Church Hub'}
                  >
                    {stickyModuleTitle ?? churchName ?? 'Church Hub'}
                  </p>
                  {showMobilePageTitle && !stickyModuleTitle ? (
                    <h1 className="truncate font-heading text-base font-bold leading-tight sm:text-lg">
                      {pageTitle}
                    </h1>
                  ) : null}
                </div>
              ) : (
                <div className="min-w-0 flex-1 xl:hidden" />
              )}
              <div className="ml-auto flex min-w-0 shrink-0 items-center justify-end gap-0.5 sm:gap-1.5">
                <ServiceUnitSwitcher
                  isChurchStaff={isChurchStaff}
                  unitAdminUnitIds={unitAdminUnitIds}
                  unitDeputyUnitIds={unitDeputyUnitIds}
                  workforceLeaderUnitIds={workforceLeaderUnitIds}
                  establishmentLeaderUnitIds={establishmentLeaderUnitIds}
                  otherServiceUnitIds={otherServiceUnitIds}
                  ministryCellsHatIds={ministryCellsHats.map((hat) => hat.id)}
                />
                <div className="flex shrink-0 items-center gap-0.5 max-sm:gap-px">
                  {isWsfCommandCentreUser ? (
                    <WsfReplyModal showLabel />
                  ) : !pathname.startsWith('/dashboard/wsf') &&
                    !pathname.startsWith('/dashboard/cell-minister') ? (
                    <WsfReplyModal />
                  ) : null}
                  {(isChurchStaff ||
                    (unitAdminUnitIds.length > 0 && workforceLeaderUnitIds.length === 0)) &&
                  !pathname.startsWith('/dashboard/workforce') ? (
                    <WorkforceReplyModal />
                  ) : null}
                </div>
                {!isPlatformOperator ? <HelpMeLauncher /> : null}
                <NotificationBell />
                {showMobileApp ? (
                  <Link
                    href="/dashboard/settings"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-2 ring-border sm:h-10 sm:w-10"
                    aria-label="Account settings"
                  >
                    {avatarUser ? (
                      <UserAvatar user={avatarUser} className="h-8 w-8 sm:h-9 sm:w-9" fallbackClassName="text-[10px]" />
                    ) : (
                      <Avatar className="h-8 w-8 sm:h-9 sm:w-9">
                        <AvatarFallback className="bg-primary text-[10px] text-primary-foreground">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                    )}
                  </Link>
                ) : null}
                <LogoutButton
                  variant="header"
                  className={cn(
                    showMobileApp ? 'hidden xl:inline-flex' : 'h-9 w-9 px-0',
                  )}
                />
              </div>
            </div>
          </header>

          <SkipToMain />
          <TabStripWheelChain />
          {!isPlatformOperator ? <WhatsNewBanner /> : null}
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              'app-main membership-hub-root min-h-0 flex-1 overflow-x-hidden overflow-y-auto focus:outline-none overscroll-y-contain',
              hasModuleHero && 'app-main--module-hero',
              showMobileApp && 'pb-[calc(4.25rem+env(safe-area-inset-bottom))] xl:pb-0',
            )}
          >
            {children}
          </main>
        </div>

        {isPlatformOperator && platformMenuOpen ? (
          <div className="fixed inset-0 z-50 xl:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-slate-950/50"
              aria-label="Close platform menu"
              onClick={() => setPlatformMenuOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar shadow-xl">
              <DesktopSidebar
                expanded
                onNavigate={() => setPlatformMenuOpen(false)}
                onToggleExpanded={() => setPlatformMenuOpen(false)}
              />
            </aside>
          </div>
        ) : null}

        {showMobileApp && (
          <>
            <MobileTabBar
              onMoreOpen={() => setMoreOpen(true)}
              primaryItems={mobilePrimaryNav}
              overflowHrefs={mobileOverflowHrefs}
            />
            <MobileMoreMenu
              open={moreOpen}
              onClose={() => setMoreOpen(false)}
              memberNav={useStaffStyleNav ? memberNav : [...memberNav, ...discipleshipNav]}
              allMemberNav={MEMBER_NAV}
              staffNav={[...staffNav, ...discipleshipNav]}
              staffCommunityNav={staffCommunityNav}
              isChurchStaff={useStaffStyleNav}
              primaryHrefs={mobilePrimaryNav.map((item) => item.href)}
              communityCollapsedByDefault
            />
          </>
        )}
      </div>
    </div>
  );
}
