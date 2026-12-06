import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.module';
import { ModuleAccessService } from '../access/module-access.service';
import { AuthzDenialService } from '../../common/security/authz-denial.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';

export const DISCIPLESHIP_CODES = ['WINNING_FOUNDATION', 'BAPTISM', 'BCC', 'LDC', 'LCC'] as const;
export type DiscipleshipCode = (typeof DISCIPLESHIP_CODES)[number];

export const NEXT_DISCIPLESHIP_CLASS: Record<DiscipleshipCode, DiscipleshipCode | null> = {
  WINNING_FOUNDATION: 'BAPTISM',
  BAPTISM: 'BCC',
  BCC: 'LDC',
  LDC: 'LCC',
  LCC: null,
};

const MAX_OPEN = 2;

function sanitizeLessonText(value: string, max: number) {
  return value.replace(/\0/g, '').replace(/<[^>]*>/g, '').slice(0, max);
}

@Injectable()
export class DiscipleshipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleAccess: ModuleAccessService,
    private readonly audit: SecurityAuditService,
    private readonly authzDenial: AuthzDenialService,
  ) {}

  async access(churchId: string, userId: string) {
    const gate = await this.gate(churchId, userId, null);
    if (!gate.canView) {
      return { canLead: false, canView: false, teacherCodes: [] as string[] };
    }
    const taught = await this.prisma.discipleshipTeacher.findMany({
      where: { churchId, userId },
      select: { class: { select: { code: true } } },
    });
    return {
      canLead: gate.canLead,
      canView: gate.canView,
      teacherCodes: taught.map((row) => row.class.code),
    };
  }

  async getClass(churchId: string, userId: string, code: DiscipleshipCode) {
    const gate = await this.gate(churchId, userId, code);
    if (!gate.canView) {
      this.recordDenied(churchId, userId, `discipleship_class:${code}`);
      throw new ForbiddenException('Discipleship access denied');
    }
    const row = await this.prisma.discipleshipClass.findFirst({
      where: { churchId, code },
      include: {
        enrollments: gate.canLead || gate.taught,
        teachers: true,
        lessons: { orderBy: { sortOrder: 'asc' } },
      },
    });
    const canSeeStudents = gate.canLead || gate.taught;
    const memberIds = canSeeStudents ? row?.enrollments.map((item) => item.memberId) ?? [] : [];
    const teacherIds = row?.teachers.map((item) => item.userId) ?? [];
    const [members, teachers, openCount] = await Promise.all([
      memberIds.length
        ? this.prisma.member.findMany({
            where: { churchId, id: { in: memberIds }, deletedAt: null },
            select: { id: true, firstName: true, lastName: true },
          })
        : [],
      teacherIds.length
        ? this.prisma.user.findMany({
            where: { churchId, id: { in: teacherIds } },
            select: { id: true, firstName: true, lastName: true },
          })
        : [],
      this.prisma.discipleshipClass.count({ where: { churchId, status: 'OPEN' } }),
    ]);
    const memberName = new Map(members.map((member) => [member.id, `${member.firstName} ${member.lastName}`.trim()]));
    const teacherName = new Map(teachers.map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]));
    const mapStudent = (item: { id: string; memberId: string; status: string }) => ({
      id: item.id,
      ...(gate.canLead ? { memberId: item.memberId } : {}),
      name: memberName.get(item.memberId),
      status: item.status,
    });
    return {
      canLead: gate.canLead,
      code,
      status: row?.status ?? 'CLOSED',
      openCount,
      nextCode: NEXT_DISCIPLESHIP_CLASS[code],
      registered: canSeeStudents
        ? (row?.enrollments ?? [])
            .filter((item) => item.status === 'REGISTERED' && memberName.has(item.memberId))
            .map(mapStudent)
        : [],
      roll: canSeeStudents
        ? (row?.enrollments ?? [])
            .filter((item) => item.status === 'OPEN' && memberName.has(item.memberId))
            .map(mapStudent)
        : [],
      completed: canSeeStudents
        ? (row?.enrollments ?? [])
            .filter((item) => item.status === 'COMPLETED' && memberName.has(item.memberId))
            .map((item) => ({
              id: item.id,
              ...(gate.canLead ? { memberId: item.memberId } : {}),
              name: memberName.get(item.memberId),
            }))
        : [],
      pending: gate.canLead
        ? (row?.enrollments ?? [])
            .filter((item) => item.status === 'PENDING' && memberName.has(item.memberId))
            .map((item) => ({ id: item.id, memberId: item.memberId, name: memberName.get(item.memberId) }))
        : [],
      teachers: (row?.teachers ?? []).map((item) => ({
        ...(gate.canLead ? { userId: item.userId } : {}),
        name: teacherName.get(item.userId) ?? 'Teacher',
      })),
      lessons: (row?.lessons ?? []).map((item) => ({ id: item.id, title: item.title, body: item.body })),
    };
  }

  async openClass(churchId: string, userId: string, code: DiscipleshipCode) {
    const gate = await this.requireLead(churchId, userId);
    const row = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.discipleshipClass.findFirst({ where: { churchId, code } });
        if (existing?.status === 'OPEN') return existing;
        const openCount = await tx.discipleshipClass.count({ where: { churchId, status: 'OPEN' } });
        if (openCount >= MAX_OPEN) throw new BadRequestException('Two classes are already open. Complete one first.');
        return existing
          ? tx.discipleshipClass.update({
              where: { churchId_code: { churchId, code } },
              data: { status: 'OPEN', completedAt: null, completedByUserId: null },
            })
          : tx.discipleshipClass.create({ data: { churchId, code, status: 'OPEN' } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_CLASS_OPENED', targetType: 'DiscipleshipClass', targetId: row.id });
    return this.getClass(churchId, gate.userId, code);
  }

  async completeClass(churchId: string, userId: string, code: DiscipleshipCode) {
    await this.requireLead(churchId, userId);
    const row = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code } });
    if (!row || row.status !== 'OPEN') throw new BadRequestException('This class is not open');
    await this.prisma.$transaction([
      this.prisma.discipleshipClass.update({
        where: { churchId_code: { churchId, code } },
        data: { status: 'COMPLETED', completedAt: new Date(), completedByUserId: userId },
      }),
      this.prisma.discipleshipEnrollment.updateMany({
        where: { churchId, classId: row.id, status: 'OPEN' },
        data: { status: 'COMPLETED' },
      }),
    ]);
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_CLASS_COMPLETED', targetType: 'DiscipleshipClass', targetId: row.id });
    return this.getClass(churchId, userId, code);
  }

  async enroll(churchId: string, userId: string, code: DiscipleshipCode, memberId: string) {
    await this.requireLead(churchId, userId);
    const row = await this.openClassRow(churchId, code);
    await this.place(churchId, row.id, memberId, false);
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_ENROLLED', targetType: 'Member', targetId: memberId, metadata: { code } });
    return this.getClass(churchId, userId, code);
  }

  async startStudent(churchId: string, userId: string, code: DiscipleshipCode, enrollmentId: string) {
    await this.requireLead(churchId, userId);
    const row = await this.openClassRow(churchId, code);
    const enrollment = await this.prisma.discipleshipEnrollment.findFirst({
      where: { id: enrollmentId, churchId, classId: row.id, status: 'REGISTERED' },
    });
    if (!enrollment) throw new NotFoundException('Registered student not found');
    await this.prisma.$transaction(
      async (tx) => {
        const openCount = await tx.discipleshipEnrollment.count({
          where: { churchId, memberId: enrollment.memberId, status: 'OPEN', id: { not: enrollment.id } },
        });
        if (openCount >= MAX_OPEN) throw new BadRequestException('This person is already in two classes.');
        const updated = await tx.discipleshipEnrollment.updateMany({
          where: { id: enrollment.id, churchId, classId: row.id, status: 'REGISTERED' },
          data: { status: 'OPEN' },
        });
        if (!updated.count) throw new NotFoundException('Registered student not found');
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.audit.append({
      churchId,
      actorId: userId,
      action: 'DISCIPLESHIP_STARTED',
      targetType: 'Member',
      targetId: enrollment.memberId,
      metadata: { code },
    });
    return this.getClass(churchId, userId, code);
  }

  async advanceStudent(churchId: string, userId: string, code: DiscipleshipCode, enrollmentId: string) {
    await this.requireLead(churchId, userId);
    const row = await this.openClassRow(churchId, code);
    const enrollment = await this.prisma.discipleshipEnrollment.findFirst({
      where: { id: enrollmentId, churchId, classId: row.id, status: 'OPEN' },
    });
    if (!enrollment) throw new NotFoundException('Active student not found');
    const nextCode = NEXT_DISCIPLESHIP_CLASS[code];
    if (!nextCode) throw new BadRequestException('This is the final class');
    const advanced = await this.prisma.discipleshipEnrollment.updateMany({
      where: { id: enrollment.id, churchId, classId: row.id, status: 'OPEN' },
      data: { status: 'COMPLETED' },
    });
    if (!advanced.count) throw new NotFoundException('Active student not found');
    await this.prisma.memberActivityLog.create({
      data: {
        churchId,
        memberId: enrollment.memberId,
        actorUserId: userId,
        type: 'CLASS_COMPLETED',
        summary: `Completed ${code} discipleship class`,
        metadata: { discipleshipCode: code, enrollmentId: enrollment.id },
      },
    });
    await this.audit.append({
      churchId,
      actorId: userId,
      action: 'DISCIPLESHIP_ADVANCED',
      targetType: 'Member',
      targetId: enrollment.memberId,
      metadata: { from: code, to: nextCode },
    });
    await this.queueNextClass(churchId, enrollment.memberId, nextCode);
    return this.getClass(churchId, userId, code);
  }

  async confirm(churchId: string, userId: string, code: DiscipleshipCode, enrollmentId: string) {
    await this.requireLead(churchId, userId);
    const row = await this.openClassRow(churchId, code);
    const enrollment = await this.prisma.discipleshipEnrollment.findFirst({
      where: { id: enrollmentId, churchId, classId: row.id, status: 'PENDING' },
    });
    if (!enrollment) throw new NotFoundException('Waiting enrollment not found');
    await this.place(churchId, row.id, enrollment.memberId, true);
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_BAPTISM_CONFIRMED', targetType: 'Member', targetId: enrollment.memberId });
    return this.getClass(churchId, userId, code);
  }

  async enrollBaptismFromFollowUp(churchId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({ where: { id: memberId, churchId, deletedAt: null }, select: { id: true } });
    if (!member) return;
    let row = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code: 'BAPTISM' } });
    if (!row) row = await this.prisma.discipleshipClass.create({ data: { churchId, code: 'BAPTISM', status: 'CLOSED' } });
    const existing = await this.prisma.discipleshipEnrollment.findFirst({
      where: { churchId, classId: row.id, memberId },
    });
    if (existing?.status === 'OPEN' || existing?.status === 'REGISTERED') return;
    const openCount = await this.prisma.discipleshipEnrollment.count({ where: { churchId, memberId, status: 'OPEN' } });
    const status =
      row.status === 'OPEN' && openCount < MAX_OPEN ? 'REGISTERED' : 'PENDING';
    if (existing) {
      await this.prisma.discipleshipEnrollment.updateMany({
        where: { id: existing.id, churchId },
        data: { status },
      });
    } else {
      await this.prisma.discipleshipEnrollment.create({ data: { churchId, classId: row.id, memberId, status } });
    }
    await this.audit.append({
      churchId,
      actorId: null,
      action: 'DISCIPLESHIP_ENROLLED',
      targetType: 'Member',
      targetId: memberId,
      metadata: { code: 'BAPTISM', source: 'follow-up' },
    });
  }

  async saveLessons(churchId: string, userId: string, code: DiscipleshipCode, lessons: { title: string; body: string }[]) {
    await this.requireLead(churchId, userId);
    const row = await this.ensureClass(churchId, code);
    await this.prisma.$transaction(async (tx) => {
      await tx.discipleshipLesson.deleteMany({ where: { churchId, classId: row.id } });
      if (lessons.length) {
        await tx.discipleshipLesson.createMany({
          data: lessons.map((lesson, sortOrder) => ({
            churchId,
            classId: row.id,
            title: sanitizeLessonText(lesson.title, 200),
            body: sanitizeLessonText(lesson.body, 8000),
            sortOrder,
          })),
        });
      }
    });
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_OUTLINE_SAVED', targetType: 'DiscipleshipClass', targetId: row.id });
    return this.getClass(churchId, userId, code);
  }

  async importLessons(churchId: string, userId: string, code: DiscipleshipCode, text: string) {
    const lessons = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 200)
      .map((line) => {
        const [title, ...rest] = line.split('|');
        return { title: (title || 'Lesson').trim().slice(0, 200), body: rest.join('|').trim().slice(0, 8000) };
      });
    if (!lessons.length) throw new BadRequestException('Add one lesson per line as Title | notes');
    return this.saveLessons(churchId, userId, code, lessons);
  }

  async assignTeacher(churchId: string, userId: string, code: DiscipleshipCode, teacherUserId: string) {
    await this.requireLead(churchId, userId);
    const teacher = await this.prisma.user.findFirst({ where: { id: teacherUserId, churchId, isActive: true }, select: { id: true } });
    if (!teacher) throw new NotFoundException('User not found');
    const row = await this.ensureClass(churchId, code);
    await this.prisma.discipleshipTeacher.upsert({
      where: { classId_userId: { classId: row.id, userId: teacherUserId } },
      create: { churchId, classId: row.id, userId: teacherUserId },
      update: {},
    });
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_TEACHER_ASSIGNED', targetType: 'User', targetId: teacherUserId, metadata: { code } });
    return this.getClass(churchId, userId, code);
  }

  async removeTeacher(churchId: string, userId: string, code: DiscipleshipCode, teacherUserId: string) {
    await this.requireLead(churchId, userId);
    const row = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code } });
    if (!row) throw new NotFoundException('Class not found');
    await this.prisma.discipleshipTeacher.deleteMany({ where: { churchId, classId: row.id, userId: teacherUserId } });
    const still = await this.prisma.discipleshipTeacher.count({ where: { churchId, userId: teacherUserId } });
    if (!still) await this.detachRole(teacherUserId, 'CLASS_TEACHER');
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_TEACHER_REMOVED', targetType: 'User', targetId: teacherUserId, metadata: { code } });
    return this.getClass(churchId, userId, code);
  }

  async grantLeader(churchId: string, userId: string, leaderUserId: string) {
    const gate = await this.gate(churchId, userId, null);
    if (!gate.staff) {
      this.recordDenied(churchId, userId, 'discipleship_grant_leader');
      throw new ForbiddenException('Only a Church Admin or Pastor can assign a Discipleship Leader');
    }
    const leader = await this.prisma.user.findFirst({ where: { id: leaderUserId, churchId, isActive: true }, select: { id: true } });
    if (!leader) throw new NotFoundException('User not found');
    await this.attachRole(leaderUserId, 'DISCIPLESHIP_LEADER', 'Discipleship Leader');
    await this.audit.append({ churchId, actorId: userId, action: 'DISCIPLESHIP_LEADER_ASSIGNED', targetType: 'User', targetId: leaderUserId });
    return { ok: true };
  }

  async searchMembers(churchId: string, userId: string, q: string) {
    const gate = await this.gate(churchId, userId, null);
    if (!gate.canLead) {
      this.recordDenied(churchId, userId, 'discipleship_member_search');
      throw new ForbiddenException('Discipleship access denied');
    }
    const query = q.trim().slice(0, 80);
    if (query.length < 2) return [];
    const members = await this.prisma.member.findMany({
      where: {
        churchId,
        deletedAt: null,
        OR: [
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: { id: true, firstName: true, lastName: true },
      take: 8,
    });
    return members.map((member) => ({ id: member.id, name: `${member.firstName} ${member.lastName}`.trim() }));
  }

  async searchUsers(churchId: string, userId: string, q: string) {
    const gate = await this.gate(churchId, userId, null);
    if (!gate.canLead) {
      this.recordDenied(churchId, userId, 'discipleship_user_search');
      throw new ForbiddenException('Discipleship access denied');
    }
    const query = q.trim().slice(0, 80);
    if (query.length < 2) return [];
    const users = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        OR: [
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: { id: true, firstName: true, lastName: true },
      take: 8,
    });
    return users.map((user) => ({ id: user.id, name: `${user.firstName} ${user.lastName}`.trim() }));
  }

  private async place(churchId: string, classId: string, memberId: string, confirming: boolean) {
    const member = await this.prisma.member.findFirst({ where: { id: memberId, churchId, deletedAt: null }, select: { id: true } });
    if (!member) throw new NotFoundException('Congregant not found');
    const existing = await this.prisma.discipleshipEnrollment.findFirst({ where: { churchId, classId, memberId } });
    if (existing?.status === 'OPEN') return;
    const openCount = await this.prisma.discipleshipEnrollment.count({
      where: { churchId, memberId, status: 'OPEN', ...(existing ? { id: { not: existing.id } } : {}) },
    });
    if (openCount >= MAX_OPEN) {
      throw new BadRequestException(
        confirming
          ? 'This person is already in two classes. Complete one, then confirm Baptism.'
          : 'This person is already in two classes.',
      );
    }
    const status = confirming ? 'OPEN' : 'REGISTERED';
    if (existing) {
      await this.prisma.discipleshipEnrollment.updateMany({
        where: { id: existing.id, churchId, classId },
        data: { status },
      });
    } else {
      await this.prisma.discipleshipEnrollment.create({ data: { churchId, classId, memberId, status } });
    }
  }

  private async queueNextClass(churchId: string, memberId: string, code: DiscipleshipCode) {
    let row = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code } });
    if (!row) row = await this.prisma.discipleshipClass.create({ data: { churchId, code, status: 'CLOSED' } });
    const existing = await this.prisma.discipleshipEnrollment.findFirst({ where: { churchId, classId: row.id, memberId } });
    if (existing?.status === 'OPEN' || existing?.status === 'REGISTERED') return;
    const openCount = await this.prisma.discipleshipEnrollment.count({ where: { churchId, memberId, status: 'OPEN' } });
    const registeredCount = await this.prisma.discipleshipEnrollment.count({
      where: { churchId, memberId, status: 'REGISTERED', ...(existing ? { id: { not: existing.id } } : {}) },
    });
    let status: 'REGISTERED' | 'OPEN' | 'PENDING' = 'REGISTERED';
    if (row.status === 'OPEN' && openCount < MAX_OPEN) status = 'REGISTERED';
    else if (row.status === 'OPEN' && openCount + registeredCount < MAX_OPEN) status = 'REGISTERED';
    else if (row.status !== 'OPEN') status = 'REGISTERED';
    else status = 'PENDING';
    if (existing) {
      await this.prisma.discipleshipEnrollment.updateMany({
        where: { id: existing.id, churchId, classId: row.id },
        data: { status },
      });
    } else {
      await this.prisma.discipleshipEnrollment.create({ data: { churchId, classId: row.id, memberId, status } });
    }
  }

  private async openClassRow(churchId: string, code: DiscipleshipCode) {
    const row = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code } });
    if (!row || row.status !== 'OPEN') throw new BadRequestException('Open this class first');
    return row;
  }

  private async ensureClass(churchId: string, code: DiscipleshipCode) {
    const existing = await this.prisma.discipleshipClass.findFirst({ where: { churchId, code } });
    if (existing) return existing;
    return this.prisma.discipleshipClass.create({ data: { churchId, code, status: 'CLOSED' } });
  }

  private async requireLead(churchId: string, userId: string) {
    const gate = await this.gate(churchId, userId, null);
    if (!gate.canLead) {
      this.recordDenied(churchId, userId, 'discipleship_mutate');
      throw new ForbiddenException('Only a Discipleship Leader, Church Admin, or Pastor can change a class');
    }
    return gate;
  }

  private recordDenied(churchId: string, userId: string, reason: string) {
    this.authzDenial.recordDenial({
      churchId,
      actorId: userId,
      gate: 'discipleship',
      reason,
      route: '/discipleship',
    });
  }

  private async gate(churchId: string, userId: string, code: DiscipleshipCode | null) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      include: { roles: { include: { role: true } }, member: { select: { id: true } } },
    });
    if (!user) {
      this.recordDenied(churchId, userId, 'discipleship_user');
      throw new ForbiddenException('Discipleship access denied');
    }
    const names = user.roles.map((item) => item.role.name);
    const staff = names.includes('ADMIN') || names.includes('PASTOR');
    const canLead = staff || names.includes('DISCIPLESHIP_LEADER');
    const [oversight, establishment, taught] = await Promise.all([
      this.moduleAccess.resolveOversightUnitIds({ churchId, memberId: user.member?.id ?? null }),
      this.moduleAccess.resolveEstablishmentLeaderUnitIds({ churchId, memberId: user.member?.id ?? null }),
      code
        ? this.prisma.discipleshipTeacher.findFirst({ where: { churchId, userId, class: { code } }, select: { id: true } })
        : this.prisma.discipleshipTeacher.findFirst({ where: { churchId, userId }, select: { id: true } }),
    ]);
    const taughtThisClass = Boolean(taught);
    const canView = canLead || oversight.workforceLeaderUnitIds.length > 0 || establishment.length > 0 || taughtThisClass;
    return { userId, canLead, canView, staff, taught: taughtThisClass };
  }

  private async attachRole(userId: string, name: string, description: string) {
    const role = await this.prisma.role.upsert({
      where: { name },
      create: { name, description, scope: 'TENANT' },
      update: {},
    });
    await this.prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      create: { userId, roleId: role.id },
      update: {},
    });
  }

  private async detachRole(userId: string, name: string) {
    const role = await this.prisma.role.findUnique({ where: { name } });
    if (!role) return;
    const removed = await this.prisma.userRole.deleteMany({ where: { userId, roleId: role.id } });
    if (removed.count) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }
}
