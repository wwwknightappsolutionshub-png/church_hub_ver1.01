import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthzDenialService } from '../../common/security/authz-denial.service';
import { resolveClientIp } from '../../common/security/client-ip';
import { ModuleAccessService } from '../access/module-access.service';
import { ModuleGrantsService } from '../access/module-grants.service';
import { resolveModuleKeyForApiPath } from '../access/module-grant.catalog';
import { MODULE_GATE_KEY, SKIP_MODULE_GATE_KEY, type ModuleGateType } from './decorators';

const GATE_MESSAGES: Record<ModuleGateType, string> = {
  followUp:
    'Establishment requires church staff, Follow-up / Harvesters / Prayer / WFS unit membership, a WSF cell leader role, or an approved discipleship role.',
  serviceUnitHub:
    'Service Unit Hub requires an active membership (New Member, Active Member, or Discipled) or service unit assignment.',
  profile:
    'My Profile requires a linked member record beyond Visitor status (New Member, Active Member, or Discipled).',
  busMinistry:
    'Bus ministry requires church staff, an active membership, or a driver role.',
  youth:
    'Youth Hub requires church staff, a youth role, youth group membership, or a parent link.',
  communications:
    'Communication Hub requires church staff or an active church membership.',
  communityHub:
    'Community Hub requires church staff or an active church membership.',
};

const GATE_MODULE: Partial<Record<ModuleGateType, string>> = {
  followUp: '/dashboard/establishment',
  serviceUnitHub: '/dashboard/service-units',
  youth: '/dashboard/youth',
  communications: '/dashboard/communications',
  busMinistry: '/dashboard/bus',
};

@Injectable()
export class ModuleAccessGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private readonly moduleAccess: ModuleAccessService,
    private readonly grants: ModuleGrantsService,
    private readonly authzDenial: AuthzDenialService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skipGate = this.reflector.getAllAndOverride<boolean>(SKIP_MODULE_GATE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipGate) return true;

    const gate = this.reflector.getAllAndOverride<ModuleGateType | undefined>(MODULE_GATE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const rawPath = String(request.path ?? request.originalUrl ?? request.url ?? '');
    const resolved = user?.churchId
      ? await resolveModuleKeyForApiPath(rawPath, (postId) =>
          this.moduleAccess.communityHubPostType(user.churchId, postId),
        )
      : await resolveModuleKeyForApiPath(rawPath);
    if (resolved === 'deny') {
      this.deny(request, user, 'communityHub', 'This module is turned off for your account');
      throw new ForbiddenException('This module is turned off for your account');
    }
    const apiKey = resolved;
    if (apiKey && user?.churchId) {
      const tenantOn = await this.moduleAccess.isTenantModuleEnabledForDashboard(user.churchId, apiKey);
      if (!tenantOn) {
        this.deny(request, user, apiKey, 'This module is turned off for this church');
        throw new ForbiddenException('This module is turned off for this church');
      }
    }
    const decision =
      (apiKey || gate) && user?.userId && user?.churchId
        ? await this.grants.decision(user.userId, user.churchId)
        : { allow: [] as string[], deny: [] as string[] };
    if (apiKey && decision.deny.includes(apiKey)) {
      this.deny(request, user, apiKey, 'This module is turned off for your account');
      throw new ForbiddenException('This module is turned off for your account');
    }
    if (!gate) return true;

    if (!user?.userId || !user?.churchId) {
      this.deny(request, user, gate, 'Authentication required');
      throw new ForbiddenException('Authentication required');
    }

    let allowed = false;
    switch (gate) {
      case 'followUp':
        allowed = await this.moduleAccess.assertFollowUpAccess(user.userId, user.churchId);
        break;
      case 'serviceUnitHub':
        allowed = await this.moduleAccess.assertServiceUnitHubAccess(user.userId, user.churchId);
        break;
      case 'profile':
        allowed = await this.moduleAccess.assertMyProfileAccess(user.userId, user.churchId);
        break;
      case 'busMinistry':
        allowed = await this.moduleAccess.assertBusMinistryAccess(user.userId, user.churchId);
        break;
      case 'youth':
        allowed = await this.moduleAccess.assertYouthAccess(user.userId, user.churchId);
        break;
      case 'communications':
        allowed = await this.moduleAccess.assertCommunicationsAccess(user.userId, user.churchId);
        break;
      case 'communityHub':
        allowed = await this.moduleAccess.assertCommunityHubAccess(user.userId, user.churchId);
        break;
    }

    const gateModule = GATE_MODULE[gate];
    if (allowed && gateModule && decision.deny.includes(gateModule)) allowed = false;

    if (!allowed) {
      this.deny(request, user, gate, GATE_MESSAGES[gate]);
      throw new ForbiddenException(GATE_MESSAGES[gate]);
    }
    return true;
  }

  private deny(
    request: {
      ip?: string;
      socket?: { remoteAddress?: string };
      method?: string;
      url?: string;
      originalUrl?: string;
    },
    user: { userId?: string; churchId?: string } | undefined,
    gate: ModuleGateType | string,
    reason: string,
  ) {
    this.authzDenial.recordDenial({
      actorId: user?.userId ?? null,
      churchId: user?.churchId ?? null,
      ip: resolveClientIp(request),
      route: `${request.method ?? 'GET'} ${request.originalUrl ?? request.url ?? ''}`,
      reason,
      required: gate,
      gate: 'ModuleAccessGuard',
    });
  }
}
