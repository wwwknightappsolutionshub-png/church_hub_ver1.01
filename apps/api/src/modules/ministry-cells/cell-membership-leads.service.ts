import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignCellMembershipLeadSchema,
  PatchCellMembershipLeadSchema,
  type AssignCellMembershipLeadInput,
  type PatchCellMembershipLeadInput,
} from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import {
  MinistryCellsAccessService,
  type CellMembershipLeadsHub,
} from './ministry-cells-access.service';
import { MinistryCellsSuggestService } from './ministry-cells-suggest.service';
import { FollowUpService } from '../follow-up/follow-up.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { GeoService } from '../geo/geo.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import {
  CelebrationEmailTemplatesService,
  applyCelebrationTemplate,
} from '../communications/celebration-email-templates.service';
import { escapeHtml } from '../notifications/report-digest.util';
import { cellMembershipLeadsListWhere } from './cell-membership-leads-list-scope.util';

@Injectable()
export class CellMembershipLeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly suggest: MinistryCellsSuggestService,
    private readonly followUp: FollowUpService,
    private readonly securityAudit: SecurityAuditService,
    private readonly geo: GeoService,
    private readonly email: EmailAdapter,
    private readonly celebrationTemplates: CelebrationEmailTemplatesService,
  ) {}

  private async resolveLeadBranchId(
    churchId: string,
    followUp: { wsfCellBranchId: string | null; contactPostcode: string | null },
  ): Promise<string | null> {
    if (followUp.wsfCellBranchId) return followUp.wsfCellBranchId;
    if (!followUp.contactPostcode) return null;
    return this.suggest.resolveBestBranchId(churchId, followUp.contactPostcode);
  }

  private assertBranchInHubScopeOrThrow(
    hub: CellMembershipLeadsHub,
    branch: { provinceId: string | null; zoneOrgUnitId: string | null } | null,
  ) {
    if (hub.role === 'admin' || hub.role === 'pastor') return;
    if (
      hub.orgHierarchyEnabled &&
      hub.scopedZoneOrgUnitIds.length > 0 &&
      (hub.role === 'zonalLeader' || hub.role === 'districtLeader')
    ) {
      if (branch?.zoneOrgUnitId && hub.scopedZoneOrgUnitIds.includes(branch.zoneOrgUnitId)) {
        return;
      }
      throw new ForbiddenException('Lead is outside your org area');
    }
    if (hub.role === 'provincialLeader' && hub.leaderProvinceId) {
      if (hub.orgHierarchyEnabled && hub.scopedZoneOrgUnitIds.length > 0 && branch?.zoneOrgUnitId) {
        if (hub.scopedZoneOrgUnitIds.includes(branch.zoneOrgUnitId)) return;
      }
      if (branch?.provinceId === hub.leaderProvinceId) return;
      throw new ForbiddenException('Lead is outside your province');
    }
    throw new ForbiddenException('Not allowed');
  }

  private async assertLeadVisible(
    churchId: string,
    hub: CellMembershipLeadsHub,
    followUp: { wsfCellBranchId: string | null; contactPostcode: string | null },
  ) {
    if (hub.role === 'admin' || hub.role === 'pastor') return;
    const branchId = await this.resolveLeadBranchId(churchId, followUp);
    if (!branchId) {
      throw new ForbiddenException('Lead has no cell in your area');
    }
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { provinceId: true, zoneOrgUnitId: true },
    });
    this.assertBranchInHubScopeOrThrow(hub, branch);
  }

  private async assertHubBranchScope(
    churchId: string,
    hub: CellMembershipLeadsHub,
    branch: { provinceId: string | null; zoneOrgUnitId?: string | null } | null,
  ) {
    this.assertBranchInHubScopeOrThrow(hub, {
      provinceId: branch?.provinceId ?? null,
      zoneOrgUnitId: branch?.zoneOrgUnitId ?? null,
    });
  }

  async list(user: AuthUser, churchId: string) {
    const hub = await this.access.assertCellMembershipLeadsHub(user, churchId);
    const rows = await this.prisma.followUp.findMany({
      where: cellMembershipLeadsListWhere(churchId, hub),
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        contactName: true,
        contactPostcode: true,
        contactAddressLine: true,
        contactAddressSource: true,
        wsfCellBranchId: true,
        contactEmail: true,
        createdAt: true,
        wsfCellBranch: { select: { id: true, name: true, provinceId: true } },
      },
    });

    const filtered = [];
    for (const row of rows) {
      try {
        await this.assertLeadVisible(churchId, hub, row);
      } catch {
        continue;
      }
      const suggestedBranchId =
        row.wsfCellBranchId ??
        (row.contactPostcode
          ? await this.suggest.resolveBestBranchId(churchId, row.contactPostcode)
          : null);
      let suggestedBranchName: string | null = row.wsfCellBranch?.name ?? null;
      if (suggestedBranchId && !suggestedBranchName) {
        const b = await this.prisma.cellBranch.findFirst({
          where: { id: suggestedBranchId, churchId },
          select: { name: true },
        });
        suggestedBranchName = b?.name ?? null;
      }
      filtered.push({
        followUpId: row.id,
        name: row.contactName,
        postCode: row.contactPostcode,
        actualAddress: row.contactAddressLine,
        addressSource: row.contactAddressSource,
        nearbyBranchId: suggestedBranchId,
        nearbyBranchName: suggestedBranchName,
        createdAt: row.createdAt,
      });
    }
    return { items: filtered };
  }

  async patch(user: AuthUser, churchId: string, followUpId: string, raw: PatchCellMembershipLeadInput) {
    const parsed = PatchCellMembershipLeadSchema.parse(raw);
    const hub = await this.access.assertCellMembershipLeadsHub(user, churchId);
    const existing = await this.prisma.followUp.findFirst({
      where: { id: followUpId, churchId, cellMembershipLeadAssignedAt: null },
      select: {
        id: true,
        wsfCellBranchId: true,
        contactPostcode: true,
        contactAddressSource: true,
      },
    });
    if (!existing) throw new NotFoundException('Lead not found');
    await this.assertLeadVisible(churchId, hub, existing);

    const data: {
      contactPostcode?: string | null;
      contactAddressLine?: string | null;
      contactAddressSource?: string | null;
      wsfCellBranchId?: string | null;
    } = {};

    if (parsed.contactPostcode !== undefined) {
      data.contactPostcode = parsed.contactPostcode ?? null;
    }
    if (parsed.wsfCellBranchId !== undefined) {
      if (parsed.wsfCellBranchId) {
        const branch = await this.prisma.cellBranch.findFirst({
          where: { id: parsed.wsfCellBranchId, churchId },
          select: { id: true, provinceId: true, zoneOrgUnitId: true },
        });
        if (!branch) throw new BadRequestException('Cell branch not found');
        await this.assertHubBranchScope(churchId, hub, branch);
      }
      data.wsfCellBranchId = parsed.wsfCellBranchId;
    }
    if (parsed.contactAddressLine !== undefined) {
      data.contactAddressLine = parsed.contactAddressLine?.trim() || null;
      data.contactAddressSource = data.contactAddressLine ? 'manual' : null;
    } else if (parsed.contactPostcode && existing.contactAddressSource !== 'manual') {
      const line = await this.geo.resolveAddressLine(parsed.contactPostcode);
      if (line) {
        data.contactAddressLine = line;
        data.contactAddressSource = 'geocode';
      }
    }

    if (parsed.contactPostcode && parsed.wsfCellBranchId === undefined) {
      const bid = await this.suggest.resolveBestBranchId(churchId, parsed.contactPostcode);
      if (bid) data.wsfCellBranchId = bid;
    }

    const updated = await this.prisma.followUp.updateMany({
      where: { id: followUpId, churchId },
      data,
    });
    if (updated.count !== 1) throw new NotFoundException('Lead not found');

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_MEMBERSHIP_LEAD_UPDATED',
      targetType: 'FollowUp',
      targetId: followUpId,
    });

    return this.list(user, churchId);
  }

  async assign(
    user: AuthUser,
    churchId: string,
    followUpId: string,
    raw: AssignCellMembershipLeadInput,
  ) {
    const { branchId } = AssignCellMembershipLeadSchema.parse(raw);
    const hub = await this.access.assertCellMembershipLeadsHub(user, churchId);

    const existing = await this.prisma.followUp.findFirst({
      where: { id: followUpId, churchId, cellMembershipLeadAssignedAt: null },
      select: {
        id: true,
        contactName: true,
        contactEmail: true,
        memberId: true,
        wsfCellBranchId: true,
        contactPostcode: true,
      },
    });
    if (!existing) throw new NotFoundException('Lead not found');
    await this.assertLeadVisible(churchId, hub, existing);

    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      include: {
        leader: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
    if (!branch) throw new BadRequestException('Cell branch not found');
    await this.assertHubBranchScope(churchId, hub, branch);

    await this.prisma.followUp.updateMany({
      where: { id: followUpId, churchId },
      data: { wsfCellBranchId: branchId },
    });

    let memberId = existing.memberId;
    if (!memberId) {
      const updated = await this.followUp.createMemberFromLead(churchId, followUpId, user.userId);
      memberId = updated.memberId;
    }
    if (!memberId) {
      throw new BadRequestException('Could not create member from lead');
    }

    await this.prisma.followUp.updateMany({
      where: { id: followUpId, churchId },
      data: { cellMembershipLeadAssignedAt: new Date() },
    });

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_MEMBERSHIP_LEAD_ASSIGNED',
      targetType: 'FollowUp',
      targetId: followUpId,
      metadata: { branchId, memberId },
    });

    await this.notifyLeaderAndLead(churchId, branch, existing.contactName, existing.contactEmail);

    return { ok: true, memberId, branchId };
  }

  private async notifyLeaderAndLead(
    churchId: string,
    branch: {
      id: string;
      name: string;
      leader: { id: string; email: string | null; firstName: string; lastName: string } | null;
    },
    contactName: string,
    contactEmail: string | null,
  ) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { name: true },
    });
    const churchName = church?.name ?? 'Your church';
    const firstName = contactName.trim().split(/\s+/)[0] ?? contactName;
    const ministerName = branch.leader
      ? `${branch.leader.firstName} ${branch.leader.lastName}`.trim()
      : 'your cell minister';

    if (branch.leader) {
      const title = 'New member assigned to your cell';
      const body = `${contactName} has been assigned to ${branch.name}. Please welcome them personally.`;
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: branch.leader.id,
          title,
          body,
          type: 'GENERAL',
          data: { kind: 'CELL_MEMBERSHIP_LEAD_ASSIGNED', branchId: branch.id },
        },
      });
      if (branch.leader.email) {
        await this.email.send({
          to: branch.leader.email,
          subject: `${title} — ${churchName}`,
          body,
          html: `<p>${escapeHtml(body)}</p>`,
          churchId,
          purpose: 'connect',
        });
      }
    }

    if (contactEmail) {
      const template = await this.celebrationTemplates.getTemplate(churchId, 'CELL_WELCOME');
      if (template && template.isActive !== false) {
        const vars: Record<string, string> = {
          firstName,
          fullName: contactName,
          churchName,
          cellName: branch.name,
          ministerName,
        };
        const subject = applyCelebrationTemplate(template.subject, vars);
        const html = applyCelebrationTemplate(template.bodyHtml, vars);
        await this.email.send({
          to: contactEmail,
          subject,
          body: subject,
          html,
          churchId,
          purpose: 'connect',
        });
      }
    }
  }
}