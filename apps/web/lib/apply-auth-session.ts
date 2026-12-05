import { api } from '@/lib/api';
import { setLastChurchSlug } from '@/lib/church-slug';
import {
  persistSessionRoleBucket,
  postLoginPath,
  resolveSessionRoleBucket,
} from '@/lib/session-role';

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

  return postLoginPath(bucket, {
    unitAdminUnitIds: data.unitAdminUnitIds,
    unitDeputyUnitIds: data.unitDeputyUnitIds,
    establishmentLeaderUnitIds: data.establishmentLeaderUnitIds,
    canAccessFollowUp: data.canAccessFollowUp,
    establishmentMode: data.establishmentAccess?.mode,
    isCellBranchWorkspaceUser: data.isCellBranchWorkspaceUser,
    workforceLeaderUnitIds: data.workforceLeaderUnitIds,
  });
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
    unitAdminUnitIds: me.unitAdminUnitIds,
    unitDeputyUnitIds: me.unitDeputyUnitIds,
    establishmentLeaderUnitIds: me.establishmentLeaderUnitIds,
    canAccessFollowUp: me.canAccessFollowUp,
    establishmentMode: me.establishmentAccess?.mode,
    isCellBranchWorkspaceUser: me.isCellBranchWorkspaceUser,
    workforceLeaderUnitIds: me.workforceLeaderUnitIds,
  });
}
