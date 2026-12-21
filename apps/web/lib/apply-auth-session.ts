import { api } from '@/lib/api';
import { setLastChurchSlug } from '@/lib/church-slug';
import {
  persistSessionRoleBucket,
  postLoginPath,
  resolveSessionRoleBucket,
} from '@/lib/session-role';

const POST_LOGIN_PATH_KEY = 'churchHub.postLoginPath';

function cachePostLoginPath(path: string): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(POST_LOGIN_PATH_KEY, path);
}

/** Consumes path cached by applyAuthSessionFromApi during token login (avoids duplicate /auth/me). */
export function consumeCachedPostLoginPath(): string | null {
  if (typeof window === 'undefined') return null;
  const path = sessionStorage.getItem(POST_LOGIN_PATH_KEY);
  if (path) sessionStorage.removeItem(POST_LOGIN_PATH_KEY);
  return path;
}

export function clearCachedPostLoginPath(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(POST_LOGIN_PATH_KEY);
}

export type AuthMeRouting = {
  userRoles?: string[];
  isPlatformAdmin?: boolean;
  isPlatformOperator?: boolean;
  isChurchStaff?: boolean;
  churchSlug?: string | null;
  /** Units where this user is Unit Admin (isUnitAdmin leadership). */
  unitAdminUnitIds?: string[];
  /** Units where this user is Assistant or Secretary. */
  unitDeputyUnitIds?: string[];
  establishmentLeaderUnitIds?: string[];
  canAccessFollowUp?: boolean;
  establishmentAccess?: { mode?: string | null } | null;
  /** Cell Minister / Assistant / Secretary — land on branch workspace. */
  isCellBranchWorkspaceUser?: boolean;
  isWsfCommandCentreUser?: boolean;
  canAccessMinistryCells?: boolean;
  workforceLeaderUnitIds?: string[];
};

/** Call after tokens are stored — sets slug, role bucket, returns dashboard path. */
export async function applyAuthSessionFromApi(): Promise<string> {
  const { data } = await api.get<AuthMeRouting>('/auth/me');
  const bucket = resolveSessionRoleBucket(data);
  persistSessionRoleBucket(bucket);

  if (bucket === 'platform') {
    setLastChurchSlug(null);
  } else if (data.churchSlug) {
    setLastChurchSlug(data.churchSlug);
  }

  const path = postLoginPath(bucket, {
    userRoles: data.userRoles,
    unitAdminUnitIds: data.unitAdminUnitIds,
    unitDeputyUnitIds: data.unitDeputyUnitIds,
    establishmentLeaderUnitIds: data.establishmentLeaderUnitIds,
    canAccessFollowUp: data.canAccessFollowUp,
    establishmentMode: data.establishmentAccess?.mode,
    isCellBranchWorkspaceUser: data.isCellBranchWorkspaceUser,
    isWsfCommandCentreUser: data.isWsfCommandCentreUser,
    canAccessMinistryCells: data.canAccessMinistryCells,
    isChurchStaff: data.isChurchStaff,
    workforceLeaderUnitIds: data.workforceLeaderUnitIds,
  });
  cachePostLoginPath(path);
  return path;
}

export function applyAuthSessionFromMe(me: AuthMeRouting): string {
  const bucket = resolveSessionRoleBucket(me);
  persistSessionRoleBucket(bucket);
  if (bucket === 'platform') {
    setLastChurchSlug(null);
  } else if (me.churchSlug) {
    setLastChurchSlug(me.churchSlug);
  }
  return postLoginPath(bucket, {
    userRoles: me.userRoles,
    unitAdminUnitIds: me.unitAdminUnitIds,
    unitDeputyUnitIds: me.unitDeputyUnitIds,
    establishmentLeaderUnitIds: me.establishmentLeaderUnitIds,
    canAccessFollowUp: me.canAccessFollowUp,
    establishmentMode: me.establishmentAccess?.mode,
    isCellBranchWorkspaceUser: me.isCellBranchWorkspaceUser,
    isWsfCommandCentreUser: me.isWsfCommandCentreUser,
    canAccessMinistryCells: me.canAccessMinistryCells,
    isChurchStaff: me.isChurchStaff,
    workforceLeaderUnitIds: me.workforceLeaderUnitIds,
  });
}
