import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { WORKFORCE_OVERSIGHT_UNIT_NAME } from '@church-hub/shared-types';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { PrismaService } from '../../prisma/prisma.module';
import { isUnitDeputyRole } from '../service-units/service-unit-leader-roles';
import { isWorkforceOversightUnitName } from '../service-units/workforce-insights.util';

@Injectable()
export class WorkforceReportingAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SecurityAuditService,
  ) {}

  async list(churchId: string) {
    const rows = await this.prisma.workforceReportingAssignment.findMany({
      where: { churchId },
      select: { id: true, memberId: true, serviceUnitId: true, assignedAt: true },
      orderBy: [{ memberId: 'asc' }, { serviceUnitId: 'asc' }],
    });
    return rows;
  }

  async assignableUnits(churchId: string) {
    const units = await this.prisma.serviceUnit.findMany({
      where: { churchId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return units.filter((unit) => !isWorkforceOversightUnitName(unit.name));
  }

  private async workforceUnitIds(churchId: string) {
    const units = await this.prisma.serviceUnit.findMany({
      where: {
        churchId,
        isActive: true,
        OR: [
          { name: WORKFORCE_OVERSIGHT_UNIT_NAME },
          { name: 'Workforce' },
          { name: 'Elders Team' },
        ],
      },
      select: { id: true },
    });
    return units.map((unit) => unit.id);
  }

  async eligibleLeaders(churchId: string) {
    const workforceIds = await this.workforceUnitIds(churchId);
    if (workforceIds.length === 0) return [];
    const leaders = await this.prisma.serviceUnitLeader.findMany({
      where: {
        serviceUnitId: { in: workforceIds },
        serviceUnit: { churchId },
        member: { churchId, deletedAt: null },
      },
      select: {
        memberId: true,
        isUnitAdmin: true,
        role: true,
        member: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
    const eligible = leaders.filter((row) => row.isUnitAdmin || isUnitDeputyRole(row.role));
    const byMember = new Map<string, { memberId: string; firstName: string; lastName: string; email: string | null }>();
    for (const row of eligible) {
      byMember.set(row.memberId, {
        memberId: row.member.id,
        firstName: row.member.firstName,
        lastName: row.member.lastName,
        email: row.member.email,
      });
    }
    const assignments = await this.prisma.workforceReportingAssignment.findMany({
      where: { churchId, memberId: { in: [...byMember.keys()] } },
      select: { memberId: true, serviceUnitId: true },
    });
    const byLeader = new Map<string, string[]>();
    for (const row of assignments) {
      const list = byLeader.get(row.memberId) ?? [];
      list.push(row.serviceUnitId);
      byLeader.set(row.memberId, list);
    }
    return [...byMember.values()]
      .map((leader) => ({
        ...leader,
        assignedUnitIds: byLeader.get(leader.memberId) ?? [],
      }))
      .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  }

  async assertEligibleLeader(churchId: string, memberId: string) {
    const workforceIds = await this.workforceUnitIds(churchId);
    if (workforceIds.length === 0) {
      throw new BadRequestException('Member is not a Workforce unit leader');
    }
    const row = await this.prisma.serviceUnitLeader.findFirst({
      where: {
        memberId,
        serviceUnitId: { in: workforceIds },
        serviceUnit: { churchId },
        member: { churchId, deletedAt: null },
      },
      select: { isUnitAdmin: true, role: true },
    });
    if (!row || (!row.isUnitAdmin && !isUnitDeputyRole(row.role))) {
      throw new BadRequestException('Member is not a Workforce unit leader');
    }
  }

  async assignedUnitsForMember(churchId: string, memberId: string) {
    const rows = await this.prisma.workforceReportingAssignment.findMany({
      where: { churchId, memberId },
      include: { serviceUnit: { select: { id: true, name: true, isActive: true, churchId: true } } },
    });
    return rows
      .filter(
        (row) =>
          row.serviceUnit.churchId === churchId &&
          row.serviceUnit.isActive &&
          !isWorkforceOversightUnitName(row.serviceUnit.name),
      )
      .map((row) => ({ id: row.serviceUnit.id, name: row.serviceUnit.name }));
  }

  async reportingUnitIds(churchId: string, memberId: string) {
    const units = await this.assignedUnitsForMember(churchId, memberId);
    return units.map((unit) => unit.id);
  }

  async replace(
    churchId: string,
    actorId: string,
    memberId: string,
    serviceUnitIds: string[],
    ip?: string | null,
  ) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, churchId, deletedAt: null },
      select: { id: true },
    });
    if (!member) throw new NotFoundException('Member not found');
    await this.assertEligibleLeader(churchId, memberId);

    const assignable = new Set((await this.assignableUnits(churchId)).map((unit) => unit.id));
    for (const id of serviceUnitIds) {
      if (!assignable.has(id)) throw new NotFoundException('Service unit not found in reporting scope');
    }

    const previous = await this.prisma.workforceReportingAssignment.findMany({
      where: { churchId, memberId },
      select: { serviceUnitId: true },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.workforceReportingAssignment.deleteMany({ where: { churchId, memberId } });
      if (serviceUnitIds.length > 0) {
        await tx.workforceReportingAssignment.createMany({
          data: serviceUnitIds.map((serviceUnitId) => ({
            churchId,
            memberId,
            serviceUnitId,
            assignedByUserId: actorId,
          })),
        });
      }
    });

    await this.audit.append({
      churchId,
      actorId,
      action: 'WORKFORCE_REPORTING_ASSIGNMENT_CHANGED',
      targetType: 'ChurchSetting',
      targetId: memberId,
      ip: ip ?? null,
      metadata: {
        op: 'replace',
        memberId,
        previousUnitIds: previous.map((row) => row.serviceUnitId),
        serviceUnitIds,
      },
    });

    return { memberId, serviceUnitIds };
  }
}