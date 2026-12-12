import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { ModuleAccessService } from './module-access.service';
import { DELEGABLE_MODULE_KEYS, GRANT_LEADER_ROLES } from './module-grant.catalog';
import type { UpsertModuleGrantDto } from './dto/upsert-module-grant.dto';

const MAX_GRANTS = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ModuleGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ModuleAccessService))
    private readonly moduleAccess: ModuleAccessService,
    private readonly audit: SecurityAuditService,
  ) {}

  async list(churchId: string) {
    const rows = await this.prisma.moduleAccessGrant.findMany({
      where: { churchId },
      orderBy: { updatedAt: 'desc' },
      take: MAX_GRANTS,
    });
    const userIds = rows.filter((row) => row.subjectType === 'EMAIL').map((row) => row.subjectKey);
    const unitIds = rows.filter((row) => row.subjectType === 'UNIT').map((row) => row.subjectKey);
    const [users, units] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({
            where: { churchId, id: { in: userIds } },
            select: { id: true, email: true, firstName: true, lastName: true },
          })
        : [],
      unitIds.length
        ? this.prisma.serviceUnit.findMany({
            where: { churchId, id: { in: unitIds } },
            select: { id: true, name: true },
          })
        : [],
    ]);
    const userById = new Map(users.map((user) => [user.id, user]));
    const unitById = new Map(units.map((unit) => [unit.id, unit.name]));
    return rows.map((row) => {
      const person = row.subjectType === 'EMAIL' ? userById.get(row.subjectKey) : undefined;
      return {
        id: row.id,
        subjectType: row.subjectType,
        subjectKey: row.subjectKey,
        subjectLabel:
          row.subjectType === 'EMAIL'
            ? person?.email ?? 'Removed user'
            : row.subjectType === 'UNIT'
              ? unitById.get(row.subjectKey) ?? 'Removed unit'
              : row.subjectKey,
        moduleKey: row.moduleKey,
        effect: row.effect,
        updatedAt: row.updatedAt,
      };
    });
  }

  async upsert(churchId: string, actorId: string, dto: UpsertModuleGrantDto, ip?: string | null) {
    const moduleKey = dto.moduleKey;
    if (!(DELEGABLE_MODULE_KEYS as readonly string[]).includes(moduleKey)) {
      throw new BadRequestException('That module cannot be granted');
    }
    const subjectKey = await this.resolveSubject(churchId, dto);
    if (dto.effect === 'DENY' && dto.subjectType === 'EMAIL' && subjectKey === actorId) {
      throw new BadRequestException('You cannot deny your own access — ask another church leader');
    }
    const existing = await this.prisma.moduleAccessGrant.findFirst({
      where: { churchId, subjectType: dto.subjectType, subjectKey, moduleKey },
    });
    if (!existing) {
      const count = await this.prisma.moduleAccessGrant.count({ where: { churchId } });
      if (count >= MAX_GRANTS) throw new BadRequestException('This church has reached the access-rule limit');
    }
    let savedId: string;
    if (existing) {
      const updated = await this.prisma.moduleAccessGrant.updateMany({
        where: { id: existing.id, churchId },
        data: { effect: dto.effect },
      });
      if (updated.count !== 1) throw new NotFoundException('Access rule not found');
      savedId = existing.id;
    } else {
      const created = await this.prisma.moduleAccessGrant.create({
        data: {
          churchId,
          subjectType: dto.subjectType,
          subjectKey,
          moduleKey,
          effect: dto.effect,
          createdById: actorId,
        },
      });
      if (created.churchId !== churchId) throw new NotFoundException('Access rule not found');
      savedId = created.id;
    }
    await this.audit.append({
      churchId,
      actorId,
      action: 'MODULE_ACCESS_GRANT_CHANGED',
      targetType: 'ChurchSetting',
      targetId: savedId,
      ip: ip ?? null,
      metadata: {
        op: existing ? 'update' : 'create',
        subjectType: dto.subjectType,
        subjectKey,
        moduleKey,
        effect: dto.effect,
      },
    });
    return { id: savedId, subjectType: dto.subjectType, subjectKey, moduleKey, effect: dto.effect };
  }

  async remove(churchId: string, actorId: string, id: string, ip?: string | null) {
    const row = await this.prisma.moduleAccessGrant.findFirst({ where: { id, churchId } });
    if (!row) throw new NotFoundException('Access rule not found');
    await this.prisma.moduleAccessGrant.deleteMany({ where: { id: row.id, churchId } });
    await this.audit.append({
      churchId,
      actorId,
      action: 'MODULE_ACCESS_GRANT_CHANGED',
      targetType: 'ChurchSetting',
      targetId: row.id,
      ip: ip ?? null,
      metadata: {
        op: 'delete',
        subjectType: row.subjectType,
        subjectKey: row.subjectKey,
        moduleKey: row.moduleKey,
        effect: row.effect,
      },
    });
    return { ok: true };
  }

  async decision(userId: string, churchId: string) {
    const empty = { allow: [] as string[], deny: [] as string[] };
    const ctx = await this.moduleAccess.resolveContext(userId, churchId);
    if (!ctx) return empty;
    if (this.moduleAccess.isChurchStaff(ctx)) return empty;
    const grants = await this.prisma.moduleAccessGrant.findMany({ where: { churchId }, take: MAX_GRANTS });
    if (!grants.length) return empty;
    const [oversight, cellLeader, provincial] = await Promise.all([
      this.moduleAccess.resolveOversightUnitIds(ctx),
      this.moduleAccess.isCellBranchWorkspaceUser(ctx),
      this.moduleAccess.isProvincialPastor(ctx),
    ]);
    const leaderOn: Record<string, boolean> = {
      UNIT_ADMIN: ctx.unitAdminUnitIds.length > 0,
      ESTABLISHMENT: ctx.establishmentLeaderUnitIds.length > 0,
      WORKFORCE: oversight.workforceLeaderUnitIds.length > 0,
      CELL_LEADER: cellLeader,
      PROVINCIAL_PASTOR: provincial,
    };
    const units = new Set(ctx.unitMembershipIds);
    const allow = new Set<string>();
    const deny = new Set<string>();
    for (const grant of grants) {
      const hit =
        (grant.subjectType === 'EMAIL' && grant.subjectKey === userId) ||
        (grant.subjectType === 'UNIT' && units.has(grant.subjectKey)) ||
        (grant.subjectType === 'LEADER_ROLE' && leaderOn[grant.subjectKey] === true);
      if (!hit) continue;
      if (grant.effect === 'DENY') deny.add(grant.moduleKey);
      if (grant.effect === 'ALLOW') allow.add(grant.moduleKey);
    }
    for (const key of deny) allow.delete(key);
    return { allow: [...allow], deny: [...deny] };
  }

  private async resolveSubject(churchId: string, dto: UpsertModuleGrantDto) {
    if (dto.subjectType === 'EMAIL') {
      const email = dto.subjectKey.trim().toLowerCase();
      if (!EMAIL_RE.test(email)) throw new BadRequestException('Enter an email address');
      const person = await this.prisma.user.findFirst({
        where: { churchId, isActive: true, email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (!person) throw new BadRequestException('That email is not an active user in this church');
      return person.id;
    }
    if (dto.subjectType === 'UNIT') {
      const unitId = dto.subjectKey.trim();
      if (!UUID_RE.test(unitId)) throw new BadRequestException('Choose a unit in this church');
      const unit = await this.prisma.serviceUnit.findFirst({
        where: { id: unitId, churchId, isActive: true },
        select: { id: true },
      });
      if (!unit) throw new BadRequestException('Choose a unit in this church');
      return unit.id;
    }
    const role = dto.subjectKey.trim();
    if (!GRANT_LEADER_ROLES.includes(role as (typeof GRANT_LEADER_ROLES)[number])) {
      throw new BadRequestException('Choose a leader role');
    }
    return role;
  }
}
