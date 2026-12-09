import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuthzDenialService } from '../../common/security/authz-denial.service';
import { PrismaService } from '../../prisma/prisma.module';
import { ModuleAccessService } from '../access/module-access.service';
import { ModuleGrantsService } from '../access/module-grants.service';
import type { ChopAuthzContext } from './church-chop-attendance.service';

const CHOP_MODULE_KEY = '/dashboard/chop-attendance';
const CHURCH_STAFF_ROLES = ['ADMIN', 'PASTOR', 'ASSISTANT_PASTOR'] as const;

@Injectable()
export class ChopSubmitAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleAccess: ModuleAccessService,
    private readonly grants: ModuleGrantsService,
    private readonly authzDenial: AuthzDenialService,
  ) {}

  async assertCanUseChopModule(
    userId: string,
    churchId: string,
    ctx?: ChopAuthzContext,
    reasonPrefix = 'chop_module',
  ): Promise<void> {
    const active = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      select: { id: true },
    });
    if (!active) {
      this.deny(userId, churchId, ctx, `${reasonPrefix}_inactive`);
      throw new ForbiddenException('Not allowed');
    }
    if (await this.isChurchStaff(userId, churchId)) return;
    const allowed = await this.moduleAccess.assertCommunityHubAccess(userId, churchId);
    if (!allowed) {
      this.deny(userId, churchId, ctx, `${reasonPrefix}_community`);
      throw new ForbiddenException('Morning Prayer (CHOP) is not available for your account.');
    }
    const decision = await this.grants.decision(userId, churchId);
    if (decision.deny.includes(CHOP_MODULE_KEY)) {
      this.deny(userId, churchId, ctx, `${reasonPrefix}_denied`);
      throw new ForbiddenException('This module is turned off for your account');
    }
  }

  async isChurchStaff(userId: string, churchId: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    if (!user) return false;
    return user.roles.some((r) =>
      CHURCH_STAFF_ROLES.includes(r.role.name as (typeof CHURCH_STAFF_ROLES)[number]),
    );
  }

  private deny(actorId: string, churchId: string, ctx: ChopAuthzContext | undefined, reason: string) {
    this.authzDenial.recordDenial({
      actorId,
      churchId,
      ip: ctx?.ip ?? null,
      route: ctx?.route,
      reason,
      gate: 'chop_pool',
    });
  }
}