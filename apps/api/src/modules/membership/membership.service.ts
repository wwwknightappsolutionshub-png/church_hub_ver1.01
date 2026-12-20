import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { createHash } from 'crypto';
import { MemberGender, MemberRoleType, MemberStatus, Prisma } from '@prisma/client';
import { optionalPhoneSchema } from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';
import type { PaginatedResult } from '../devotional-hub/dto/pagination.dto';
import { weekStartUtc } from '../service-units/service-units-department.util';
import {
  MEMBER_STATUS_ORDER,
  MINISTRY_INTEREST_OPTIONS,
  ONBOARDING_COMPLETE_STEP,
  ONBOARDING_STEPS,
} from './membership.constants';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { runWithTenantContextAsync } from '../../prisma/tenant-context';
import { MemberPrivacyService } from '../member-privacy/member-privacy.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { MembershipActivityService } from './membership-activity.service';
import { MembershipRegistryService } from './membership-registry.service';
import { AuthService } from '../auth/auth.service';
import { detachMemberAssignments } from '../../common/detach-member-assignments';
import { ChurchContactIdentityService } from '../../common/identity/church-contact-identity.service';
import { MinistryCellsSuggestService } from '../ministry-cells/ministry-cells-suggest.service';

function normalizeOptionalUkPhone(value?: string | null): string | null {
  if (value == null || !String(value).trim()) return null;
  const parsed = optionalPhoneSchema.safeParse(value);
  return parsed.success ? (parsed.data ?? null) : null;
}

const memberInclude = {
  family: true,
  classification: true,
  familyRole: true,
  customFieldValues: { include: { definition: true } },
  propertyAssignments: { include: { definition: true } },
  serviceUnitMemberships: { select: { serviceUnitId: true } },
  cellBranchMembership: { select: { branchId: true } },
  gamification: { include: { badges: { include: { badge: true } } } },
  parentLinks: {
    include: { child: { select: { id: true, firstName: true, lastName: true, status: true } } },
  },
  childLinks: {
    include: { parent: { select: { id: true, firstName: true, lastName: true, status: true } } },
  },
} satisfies Prisma.MemberInclude;

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: MembershipActivityService,
    private readonly registry: MembershipRegistryService,
    private readonly securityAudit: SecurityAuditService,
    private readonly memberPrivacy: MemberPrivacyService,
    @Inject(forwardRef(() => AuthService)) private readonly auth: AuthService,
    private readonly contactIdentity: ChurchContactIdentityService,
    @Inject(forwardRef(() => MinistryCellsSuggestService))
    private readonly cellSuggest: MinistryCellsSuggestService,
  ) {}

  getCatalog() {
    return {
      statuses: MEMBER_STATUS_ORDER,
      roles: ['YOUTH', 'ADULT', 'LEADER', 'DRIVER', 'EVANGELIST'],
      adminAssignableRoles: ['ADMIN', 'PASTOR'] as MemberRoleType[],
      ministryInterests: [...MINISTRY_INTEREST_OPTIONS],
      onboardingSteps: ONBOARDING_STEPS,
    };
  }

  async getStats(churchId: string) {
    await this.registry.ensureRegistryDefaults(churchId);
    const grouped = await this.prisma.member.groupBy({
      by: ['status'],
      where: { churchId },
      _count: { id: true },
    });

    const byStatus = Object.fromEntries(
      MEMBER_STATUS_ORDER.map((s) => [s, grouped.find((g) => g.status === s)?._count.id ?? 0]),
    ) as Record<MemberStatus, number>;

    const [total, inOnboarding, families, churchUnits, childrenChurch] = await Promise.all([
      this.prisma.member.count({ where: { churchId } }),
      this.prisma.member.count({
        where: { churchId, onboardingStep: { gt: 0, lt: ONBOARDING_COMPLETE_STEP } },
      }),
      this.prisma.family.count({ where: { churchId, isActive: true } }),
      this.registry.countChurchUnits(churchId),
      this.registry.countChildrenChurch(churchId),
    ]);

    return {
      total,
      inOnboarding,
      families,
      churchUnits,
      congregants: total,
      childrenChurch,
      byStatus,
    };
  }

  async listMembers(
    churchId: string,
    filters?: { status?: MemberStatus; search?: string; role?: MemberRoleType },
  ) {
    const where = this.buildMemberWhere(churchId, filters);
    return this.prisma.member.findMany({
      where,
      include: { family: { select: { id: true, name: true } } },
      orderBy: [{ status: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }],
    });
  }

  async listMembersPaginated(
    churchId: string,
    filters: {
      status?: MemberStatus;
      search?: string;
      role?: MemberRoleType;
      page: number;
      limit: number;
    },
  ): Promise<PaginatedResult<Prisma.MemberGetPayload<{ include: { family: { select: { id: true; name: true } } } }>>> {
    const page = Math.max(1, filters.page);
    const limit = Math.min(100, Math.max(1, filters.limit));
    const where = this.buildMemberWhere(churchId, filters);
    const [total, items] = await Promise.all([
      this.prisma.member.count({ where }),
      this.prisma.member.findMany({
        where,
        include: { family: { select: { id: true, name: true } } },
        orderBy: [{ status: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items,
      page,
      limit,
      total,
      totalPages: total > 0 ? Math.ceil(total / limit) : 0,
      nextCursor: null,
    };
  }

  private buildMemberWhere(
    churchId: string,
    filters?: { status?: MemberStatus; search?: string; role?: MemberRoleType },
  ): Prisma.MemberWhereInput {
    const where: Prisma.MemberWhereInput = { churchId, deletedAt: null };
    if (filters?.status) where.status = filters.status;
    if (filters?.role) where.roles = { has: filters.role };
    if (filters?.search) {
      where.OR = [
        { firstName: { contains: filters.search, mode: 'insensitive' } },
        { lastName: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
        { phone: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  async getMember(churchId: string, id: string) {
    const member = await this.prisma.member.findFirst({
      where: { id, churchId, deletedAt: null },
      include: memberInclude,
    });
    if (!member) throw new NotFoundException('Member not found');
    return member;
  }

  async createMember(
    churchId: string,
    data: {
      firstName: string;
      lastName: string;
      email?: string;
      phone?: string;
      dateOfBirth?: string;
      roles?: MemberRoleType[];
      status?: MemberStatus;
      familyId?: string;
      ministryInterests?: string[];
      address?: string;
      city?: string;
      notes?: string;
      startOnboarding?: boolean;
      bornAgain?: boolean;
      baptizedInHolySpirit?: boolean;
      userId?: string;
      title?: string;
      middleName?: string;
      suffix?: string;
      gender?: MemberGender | string;
      workEmail?: string;
      homePhone?: string;
      workPhone?: string;
      cellPhone?: string;
      hideAge?: boolean;
      membershipDate?: string;
      friendDate?: string;
      classificationId?: string | null;
      familyRoleId?: string | null;
      address2?: string;
      state?: string;
      zip?: string;
      country?: string;
      facebook?: string;
      twitter?: string;
      linkedIn?: string;
      customFields?: Record<string, string | boolean | null>;
      propertyIds?: string[];
      createFamily?: boolean;
      specialOccasion?: string;
      specialOccasionDate?: string;
      serviceUnitIds?: string[];
      cellBranchId?: string | null;
      requireContactFields?: boolean;
    },
  ) {
    this.registry.validateCongregantPayload(data);
    await this.registry.ensureRegistryDefaults(churchId);

    await this.contactIdentity.assertUnique(churchId, {
      emails: [data.email, data.workEmail],
      phones: [data.phone, data.cellPhone, data.homePhone, data.workPhone],
      excludeMemberId: undefined,
      excludeUserId: data.userId,
    });

    let familyId = data.familyId;
    if (data.createFamily) {
      const family = await this.prisma.family.create({
        data: {
          churchId,
          name: data.lastName.trim(),
          address: data.address,
          address2: data.address2,
          city: data.city,
          state: data.state,
          zip: data.zip,
          country: data.country,
          homePhone:
            normalizeOptionalUkPhone(data.homePhone) ||
            normalizeOptionalUkPhone(data.phone),
          email: data.email,
        },
      });
      familyId = family.id;
    }

    const onboardingStep = data.startOnboarding !== false ? 1 : 0;
    const created = await this.prisma.member.create({
      data: {
        churchId,
        userId: data.userId,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        title: data.title?.trim() || null,
        middleName: data.middleName?.trim() || null,
        suffix: data.suffix?.trim() || null,
        gender: this.registry.parseGender(data.gender),
        email: data.email?.trim() || null,
        workEmail: data.workEmail?.trim() || null,
        phone:
          normalizeOptionalUkPhone(data.phone) ||
          normalizeOptionalUkPhone(data.cellPhone) ||
          null,
        homePhone: normalizeOptionalUkPhone(data.homePhone),
        workPhone: normalizeOptionalUkPhone(data.workPhone),
        cellPhone: normalizeOptionalUkPhone(data.cellPhone),
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
        hideAge: data.hideAge ?? false,
        membershipDate: data.membershipDate ? new Date(data.membershipDate) : undefined,
        friendDate: data.friendDate ? new Date(data.friendDate) : undefined,
        roles: data.roles ?? ['ADULT'],
        status: data.status ?? 'VISITOR',
        familyId: familyId ?? undefined,
        classificationId: data.classificationId ?? undefined,
        familyRoleId: data.familyId || familyId ? (data.familyRoleId ?? undefined) : undefined,
        ministryInterests: data.ministryInterests ?? [],
        address: data.address,
        address2: data.address2,
        city: data.city,
        state: data.state,
        zip: data.zip,
        country: data.country,
        facebook: data.facebook?.trim() || null,
        twitter: data.twitter?.trim() || null,
        linkedIn: data.linkedIn?.trim() || null,
        notes: data.notes,
        specialOccasion: data.specialOccasion?.trim() || null,
        specialOccasionDate: data.specialOccasionDate
          ? new Date(data.specialOccasionDate)
          : undefined,
        bornAgain: data.bornAgain,
        baptizedInHolySpirit: data.baptizedInHolySpirit,
        onboardingStep,
        gamification: { create: {} },
      },
      include: memberInclude,
    });

    if (data.customFields) {
      await this.registry.syncMemberCustomFields(churchId, created.id, data.customFields);
    }
    if (data.propertyIds) {
      await this.registry.syncMemberProperties(churchId, created.id, data.propertyIds);
    }
    let cellBranchId = data.cellBranchId;
    const zip = data.zip?.trim();
    if (
      (cellBranchId === undefined || cellBranchId === null || cellBranchId === '') &&
      zip
    ) {
      const resolved = await this.cellSuggest.resolveBestBranchId(churchId, zip);
      if (resolved) cellBranchId = resolved;
    }
    if (data.serviceUnitIds !== undefined || cellBranchId !== undefined) {
      await this.registry.syncCongregantServiceGroups(churchId, created.id, {
        serviceUnitIds: data.serviceUnitIds,
        cellBranchId,
      });
    }

    await this.activity.log(
      churchId,
      created.id,
      'MEMBER_CREATED',
      `Congregant created: ${created.firstName} ${created.lastName}`,
    );
    await this.contactIdentity.syncMemberPhones(created.id);
    if (created.userId) {
      await this.contactIdentity.syncUserPhone(created.userId, created.phone ?? created.cellPhone);
    }
    return this.getMember(churchId, created.id);
  }

  async updateMember(
    churchId: string,
    id: string,
    data: Partial<{
      firstName: string;
      lastName: string;
      title: string;
      middleName: string;
      suffix: string;
      gender: MemberGender | string;
      email: string;
      workEmail: string;
      phone: string;
      homePhone: string;
      workPhone: string;
      cellPhone: string;
      dateOfBirth: string;
      hideAge: boolean;
      membershipDate: string | null;
      friendDate: string | null;
      status: MemberStatus;
      roles: MemberRoleType[];
      familyId: string | null;
      classificationId: string | null;
      familyRoleId: string | null;
      ministryInterests: string[];
      onboardingStep: number;
      address: string;
      address2: string;
      city: string;
      state: string;
      zip: string;
      country: string;
      facebook: string;
      twitter: string;
      linkedIn: string;
      notes: string;
      specialOccasion: string | null;
      specialOccasionDate: string | null;
      customFields: Record<string, string | boolean | null>;
      propertyIds: string[];
      serviceUnitIds?: string[];
      cellBranchId?: string | null;
      requireContactFields?: boolean;
    }>,
    actorUserId?: string,
  ) {
    const existing = await this.prisma.member.findFirst({
      where: { id, churchId },
      select: {
        userId: true,
        firstName: true,
        lastName: true,
        email: true,
        workEmail: true,
        homePhone: true,
        cellPhone: true,
        workPhone: true,
        phone: true,
        address: true,
        zip: true,
        cellBranchMembership: { select: { branchId: true } },
      },
    });
    if (!existing) throw new NotFoundException('Member not found');

    // Format-check only fields present on this request (avoid rejecting legacy bad stored values).
    this.registry.validateCongregantPayload({
      firstName: data.firstName ?? existing.firstName,
      lastName: data.lastName ?? existing.lastName,
      email: data.email,
      workEmail: data.workEmail,
      homePhone: data.homePhone,
      cellPhone: data.cellPhone,
      workPhone: data.workPhone,
      phone: data.phone,
      requireContactFields: false,
    });
    if (data.requireContactFields) {
      this.registry.validateCongregantPayload({
        firstName: data.firstName ?? existing.firstName,
        lastName: data.lastName ?? existing.lastName,
        email: data.email ?? existing.email ?? undefined,
        homePhone: data.homePhone ?? existing.homePhone ?? undefined,
        cellPhone: data.cellPhone ?? existing.cellPhone ?? undefined,
        phone: data.phone ?? existing.phone ?? undefined,
        address: data.address ?? existing.address ?? undefined,
        zip: data.zip ?? existing.zip ?? undefined,
        requireContactFields: true,
      });
    }

    const nextEmail = data.email !== undefined ? data.email?.trim() || null : existing.email;
    const nextWorkEmail =
      data.workEmail !== undefined ? data.workEmail?.trim() || null : existing.workEmail;
    const nextPhone =
      data.phone !== undefined ? normalizeOptionalUkPhone(data.phone) : existing.phone;
    const nextHomePhone =
      data.homePhone !== undefined ? normalizeOptionalUkPhone(data.homePhone) : existing.homePhone;
    const nextWorkPhone =
      data.workPhone !== undefined ? normalizeOptionalUkPhone(data.workPhone) : existing.workPhone;
    const nextCellPhone =
      data.cellPhone !== undefined ? normalizeOptionalUkPhone(data.cellPhone) : existing.cellPhone;

    await this.contactIdentity.assertUnique(churchId, {
      emails: [nextEmail, nextWorkEmail],
      phones: [nextPhone, nextHomePhone, nextWorkPhone, nextCellPhone],
      excludeMemberId: id,
      excludeUserId: existing.userId ?? undefined,
    });

    const {
      dateOfBirth,
      membershipDate,
      friendDate,
      customFields,
      propertyIds,
      gender,
      specialOccasionDate,
      serviceUnitIds,
      cellBranchId,
      requireContactFields: _requireContactFields,
      phone,
      homePhone,
      workPhone,
      cellPhone,
      ...rest
    } = data;
    const updated = await this.prisma.member.update({
      where: { id },
      data: {
        ...rest,
        ...(phone !== undefined ? { phone: normalizeOptionalUkPhone(phone) } : {}),
        ...(homePhone !== undefined ? { homePhone: normalizeOptionalUkPhone(homePhone) } : {}),
        ...(workPhone !== undefined ? { workPhone: normalizeOptionalUkPhone(workPhone) } : {}),
        ...(cellPhone !== undefined ? { cellPhone: normalizeOptionalUkPhone(cellPhone) } : {}),
        ...(gender !== undefined ? { gender: this.registry.parseGender(gender) } : {}),
        ...(specialOccasionDate !== undefined
          ? { specialOccasionDate: specialOccasionDate ? new Date(specialOccasionDate) : null }
          : {}),
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : dateOfBirth === null ? null : undefined,
        membershipDate:
          membershipDate === null
            ? null
            : membershipDate
              ? new Date(membershipDate)
              : undefined,
        friendDate:
          friendDate === null ? null : friendDate ? new Date(friendDate) : undefined,
      },
      include: memberInclude,
    });
    if (customFields) {
      await this.registry.syncMemberCustomFields(churchId, id, customFields);
    }
    if (propertyIds) {
      await this.registry.syncMemberProperties(churchId, id, propertyIds);
    }
    let resolvedCellBranchId = cellBranchId;
    const nextZip =
      data.zip !== undefined ? data.zip?.trim() || '' : existing.zip?.trim() || '';
    if (
      (cellBranchId === undefined || cellBranchId === null || cellBranchId === '') &&
      !existing.cellBranchMembership?.branchId &&
      nextZip
    ) {
      const auto = await this.cellSuggest.resolveBestBranchId(churchId, nextZip);
      if (auto) resolvedCellBranchId = auto;
    }
    if (serviceUnitIds !== undefined || resolvedCellBranchId !== undefined) {
      await this.registry.syncCongregantServiceGroups(churchId, id, {
        serviceUnitIds,
        cellBranchId: resolvedCellBranchId,
      });
    }
    await this.contactIdentity.syncMemberPhones(id);
    if (updated.userId) {
      await this.contactIdentity.syncUserPhone(
        updated.userId,
        updated.phone ?? updated.cellPhone,
      );
    }
    await this.activity.log(churchId, id, 'MEMBER_UPDATED', 'Congregant profile updated', {
      actorUserId,
    });
    return customFields ||
      propertyIds ||
      serviceUnitIds !== undefined ||
      resolvedCellBranchId !== undefined
      ? this.getMember(churchId, id)
      : updated;
  }

  async advanceStatus(churchId: string, id: string, actorUserId?: string) {
    const member = await this.getMember(churchId, id);
    const idx = MEMBER_STATUS_ORDER.indexOf(member.status);
    if (idx < 0 || idx >= MEMBER_STATUS_ORDER.length - 1) {
      throw new BadRequestException('Member is already at the highest lifecycle stage');
    }
    const next = MEMBER_STATUS_ORDER[idx + 1];
    const updated = await this.prisma.member.update({
      where: { id },
      data: { status: next },
      include: memberInclude,
    });
    await this.activity.log(churchId, id, 'STATUS_CHANGED', `${member.status} → ${next}`, {
      actorUserId,
      metadata: { from: member.status, to: next },
    });
    return updated;
  }

  async setStatus(churchId: string, id: string, status: MemberStatus, actorUserId?: string) {
    const member = await this.getMember(churchId, id);
    const updated = await this.prisma.member.update({
      where: { id },
      data: { status },
      include: memberInclude,
    });
    if (member.status !== status) {
      await this.activity.log(churchId, id, 'STATUS_CHANGED', `${member.status} → ${status}`, {
        actorUserId,
        metadata: { from: member.status, to: status },
      });
    }
    return updated;
  }

  async saveOnboardingStep(
    churchId: string,
    id: string,
    step: number,
    data: Partial<{
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      dateOfBirth: string;
      address: string;
      city: string;
      roles: MemberRoleType[];
      ministryInterests: string[];
      familyId: string;
      notes: string;
    }>,
  ) {
    const member = await this.getMember(churchId, id);
    if (step < 1 || step > ONBOARDING_STEPS.length) {
      throw new BadRequestException('Invalid onboarding step');
    }
    const nextStep = Math.max(member.onboardingStep, step);
    const { dateOfBirth, ...rest } = data;
    return this.prisma.member.update({
      where: { id },
      data: {
        ...rest,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
        onboardingStep: nextStep,
      },
      include: memberInclude,
    });
  }

  async completeOnboarding(churchId: string, id: string, actorUserId?: string) {
    const member = await this.getMember(churchId, id);
    if (member.onboardingStep < ONBOARDING_STEPS.length) {
      throw new BadRequestException('Complete all onboarding steps first');
    }
    const updated = await this.prisma.member.update({
      where: { id },
      data: {
        onboardingStep: ONBOARDING_COMPLETE_STEP,
        status: member.status === 'VISITOR' ? 'NEW_MEMBER' : member.status,
      },
      include: memberInclude,
    });
    await this.activity.log(churchId, id, 'ONBOARDING_COMPLETED', 'Onboarding completed', {
      actorUserId,
    });
    return updated;
  }

  async listFamilies(
    churchId: string,
    opts?: { search?: string; serviceUnitId?: string },
  ) {
    const where: Prisma.FamilyWhereInput = { churchId };
    const search = opts?.search?.trim();
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }
    if (opts?.serviceUnitId) {
      where.members = {
        some: {
          serviceUnitMemberships: { some: { serviceUnitId: opts.serviceUnitId } },
        },
      };
    }
    return this.prisma.family.findMany({
      where,
      include: {
        members: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            status: true,
            roles: true,
          },
          orderBy: { firstName: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async getFamily(churchId: string, familyId: string) {
    const family = await this.prisma.family.findFirst({
      where: { id: familyId, churchId },
      include: {
        members: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            status: true,
            roles: true,
            email: true,
            phone: true,
          },
          orderBy: { firstName: 'asc' },
        },
        propertyAssignments: {
          include: { definition: { select: { id: true, name: true, description: true } } },
        },
        customFieldValues: {
          include: { definition: { select: { id: true, label: true, fieldKey: true } } },
        },
      },
    });
    if (!family) throw new NotFoundException('Family not found');
    return family;
  }

  async getFamilyForViewer(churchId: string, familyId: string, viewerUser: AuthUser) {
    const family = await this.getFamily(churchId, familyId);
    const viewer = await this.memberPrivacy.resolveViewerFromDb(viewerUser, churchId);
    return this.memberPrivacy.projectFamily(
      churchId,
      viewer,
      family as unknown as Record<string, unknown>,
    );
  }

  async updateFamily(
    churchId: string,
    familyId: string,
    data: {
      name?: string;
      headMemberId?: string | null;
      address?: string;
      address2?: string;
      city?: string;
      state?: string;
      zip?: string;
      country?: string;
      homePhone?: string;
      email?: string;
      homeCell?: string;
      specialOccasion?: string;
      specialOccasionDate?: string | null;
      isActive?: boolean;
      customFields?: Record<string, string | boolean | null>;
      propertyIds?: string[];
    },
  ) {
    await this.getFamily(churchId, familyId);
    if (data.homePhone !== undefined && data.homePhone !== null && String(data.homePhone).trim()) {
      const parsed = optionalPhoneSchema.safeParse(data.homePhone);
      if (!parsed.success) {
        throw new BadRequestException(
          parsed.error.issues[0]?.message ?? 'Enter a valid UK home phone',
        );
      }
    }
    const { customFields, propertyIds, specialOccasionDate, ...rest } = data;
    const family = await this.prisma.family.update({
      where: { id: familyId },
      data: {
        ...(rest.name !== undefined ? { name: rest.name.trim() } : {}),
        ...(rest.headMemberId !== undefined ? { headMemberId: rest.headMemberId } : {}),
        ...(rest.address !== undefined ? { address: rest.address } : {}),
        ...(rest.address2 !== undefined ? { address2: rest.address2 } : {}),
        ...(rest.city !== undefined ? { city: rest.city } : {}),
        ...(rest.state !== undefined ? { state: rest.state } : {}),
        ...(rest.zip !== undefined ? { zip: rest.zip } : {}),
        ...(rest.country !== undefined ? { country: rest.country } : {}),
        ...(rest.homePhone !== undefined
          ? { homePhone: normalizeOptionalUkPhone(rest.homePhone) }
          : {}),
        ...(rest.email !== undefined ? { email: rest.email } : {}),
        ...(rest.homeCell !== undefined ? { homeCell: rest.homeCell?.trim() || null } : {}),
        ...(rest.specialOccasion !== undefined
          ? { specialOccasion: rest.specialOccasion?.trim() || null }
          : {}),
        ...(specialOccasionDate !== undefined
          ? { specialOccasionDate: specialOccasionDate ? new Date(specialOccasionDate) : null }
          : {}),
        ...(rest.isActive !== undefined ? { isActive: rest.isActive } : {}),
      },
      include: { members: true },
    });
    if (customFields) {
      await this.registry.syncFamilyCustomFields(churchId, familyId, customFields);
    }
    if (propertyIds) {
      await this.registry.syncFamilyProperties(churchId, familyId, propertyIds);
    }
    return family;
  }

  async createFamily(
    churchId: string,
    name: string,
    headMemberId?: string,
    actorUserId?: string,
    data?: {
      address?: string;
      address2?: string;
      city?: string;
      state?: string;
      zip?: string;
      country?: string;
      homePhone?: string;
      email?: string;
      homeCell?: string;
      specialOccasion?: string;
      specialOccasionDate?: string;
      customFields?: Record<string, string | boolean | null>;
      propertyIds?: string[];
    },
  ) {
    if (data?.homePhone != null && String(data.homePhone).trim()) {
      const parsed = optionalPhoneSchema.safeParse(data.homePhone);
      if (!parsed.success) {
        throw new BadRequestException(
          parsed.error.issues[0]?.message ?? 'Enter a valid UK home phone',
        );
      }
    }
    const family = await this.prisma.family.create({
      data: {
        churchId,
        name,
        headMemberId,
        address: data?.address,
        address2: data?.address2,
        city: data?.city,
        state: data?.state,
        zip: data?.zip,
        country: data?.country,
        homePhone: normalizeOptionalUkPhone(data?.homePhone),
        email: data?.email,
        homeCell: data?.homeCell?.trim() || null,
        specialOccasion: data?.specialOccasion?.trim() || null,
        specialOccasionDate: data?.specialOccasionDate
          ? new Date(data.specialOccasionDate)
          : undefined,
      },
      include: { members: true },
    });
    if (data?.customFields) {
      await this.registry.syncFamilyCustomFields(churchId, family.id, data.customFields);
    }
    if (data?.propertyIds) {
      await this.registry.syncFamilyProperties(churchId, family.id, data.propertyIds);
    }
    if (headMemberId) {
      await this.prisma.member.updateMany({
        where: { id: headMemberId, churchId },
        data: { familyId: family.id },
      });
      await this.activity.log(churchId, headMemberId, 'FAMILY_CREATED', `Family created: ${name}`, {
        actorUserId,
        metadata: { familyId: family.id },
      });
    }
    return this.getFamily(churchId, family.id);
  }

  async linkFamilyMember(
    churchId: string,
    memberId: string,
    familyId: string,
    actorUserId?: string,
  ) {
    const family = await this.prisma.family.findFirst({ where: { id: familyId, churchId } });
    if (!family) throw new NotFoundException('Family not found');
    await this.getMember(churchId, memberId);
    const updated = await this.prisma.member.update({
      where: { id: memberId },
      data: { familyId },
      include: memberInclude,
    });
    await this.activity.log(churchId, memberId, 'FAMILY_LINKED', `Joined family ${family.name}`, {
      actorUserId,
      metadata: { familyId },
    });
    return updated;
  }

  async linkParentGuardian(
    churchId: string,
    parentId: string,
    childId: string,
    relation = 'PARENT',
    actorUserId?: string,
  ) {
    if (parentId === childId) throw new BadRequestException('Cannot link member to themselves');
    await this.getMember(churchId, parentId);
    await this.getMember(churchId, childId);

    const existing = await this.prisma.parentGuardianLink.findUnique({
      where: { parentId_childId: { parentId, childId } },
    });
    if (existing) return existing;

    const link = await this.prisma.parentGuardianLink.create({
      data: { parentId, childId, relation },
    });
    await this.activity.log(churchId, parentId, 'GUARDIAN_LINKED', `Guardian link to member`, {
      actorUserId,
      metadata: { childId, relation },
    });
    return link;
  }

  async removeParentGuardianLink(
    churchId: string,
    parentId: string,
    childId: string,
    actorUserId?: string,
  ) {
    const parent = await this.prisma.member.findFirst({ where: { id: parentId, churchId } });
    if (!parent) throw new NotFoundException('Parent member not found');
    await this.prisma.parentGuardianLink.deleteMany({
      where: { parentId, childId },
    });
    await this.activity.log(churchId, parentId, 'GUARDIAN_REMOVED', 'Guardian link removed', {
      actorUserId,
      metadata: { childId },
    });
    return { success: true };
  }

  async deleteMember(churchId: string, id: string, actorUserId?: string) {
    const member = await this.getMember(churchId, id);
    if (member.userId && member.userId === actorUserId) {
      throw new BadRequestException('You cannot delete your own member record');
    }
    if (member.userId) {
      const linked = await this.prisma.user.findFirst({
        where: { id: member.userId, churchId },
        include: { roles: { include: { role: true } } },
      });
      const roleNames = linked?.roles.map((r) => r.role.name) ?? [];
      if (roleNames.includes('PLATFORM_ADMIN')) {
        throw new ForbiddenException('Cannot remove a platform admin through membership delete');
      }
      const provinceLeadership = await this.prisma.cellProvince.count({
        where: { churchId, leaderUserId: member.userId },
      });
      if (provinceLeadership > 0) {
        throw new BadRequestException(
          'Reassign or remove cell province leadership before deleting this member',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await detachMemberAssignments(tx as never, churchId, id, member.userId);
    });

    if (member.userId) {
      await this.auth.revokeRefreshTokensForUser(member.userId);
      await this.securityAudit.append({
        churchId,
        actorId: actorUserId ?? null,
        action: 'STAFF_DEACTIVATED',
        targetType: 'User',
        targetId: member.userId,
        metadata: { reason: 'member_soft_delete' },
      });
    }

    await this.activity.log(
      churchId,
      id,
      'MEMBER_DELETED',
      `Member soft-deleted: ${member.firstName} ${member.lastName}`,
      { actorUserId },
    );
    await this.securityAudit.append({
      churchId,
      actorId: actorUserId ?? null,
      action: 'SOFT_DELETE_MEMBER',
      targetType: 'Member',
      targetId: id,
      metadata: {
        rolesRevoked: true,
        assignmentsCleared: true,
        identityReleased: true,
        priorUserId: member.userId ?? null,
        priorEmailFingerprint: member.email
          ? this.hashForAudit(member.email.trim().toLowerCase())
          : null,
      },
    });
    return { success: true, softDeleted: true, rolesRevoked: true };
  }

  private hashForAudit(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 16);
  }

  async restoreMember(churchId: string, id: string, actorUserId?: string) {
    return runWithTenantContextAsync({ includeDeleted: true }, async () => {
      const member = await this.prisma.member.findFirst({
        where: { id, churchId, deletedAt: { not: null } },
      });
      if (!member) throw new NotFoundException('Deleted member not found');
      if (!member.email?.trim() && !member.phone?.trim() && !member.userId) {
        throw new BadRequestException(
          'This member was removed with contact identity released. Re-add them as a new member instead of restoring.',
        );
      }
      await this.prisma.member.update({
        where: { id },
        data: { deletedAt: null },
      });
      await this.securityAudit.append({
        churchId,
        actorId: actorUserId ?? null,
        action: 'RESTORE_MEMBER',
        targetType: 'Member',
        targetId: id,
      });
      await this.contactIdentity.syncMemberPhones(id);
      return this.getMember(churchId, id);
    });
  }

  async listDeletedMembers(churchId: string) {
    return runWithTenantContextAsync({ includeDeleted: true }, async () =>
      this.prisma.member.findMany({
        where: { churchId, deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        take: 200,
      }),
    );
  }

  /** GDPR / verified erasure only — hard delete after soft-delete window or DSAR. */
  async hardDeleteMemberForGdpr(churchId: string, id: string, actorUserId?: string) {
    return runWithTenantContextAsync({ includeDeleted: true }, async () => {
      const member = await this.prisma.member.findFirst({ where: { id, churchId } });
      if (!member) throw new NotFoundException('Member not found');
      await this.prisma.$transaction([
        this.prisma.followUp.updateMany({
          where: { churchId, memberId: id },
          data: { memberId: null },
        }),
        this.prisma.member.delete({ where: { id } }),
      ]);
      await this.securityAudit.append({
        churchId,
        actorId: actorUserId ?? null,
        action: 'GDPR_ERASURE',
        targetType: 'Member',
        targetId: id,
      });
      return { success: true, hardDeleted: true };
    });
  }

  async getUsheringWeeklyAttendanceFlow(churchId: string, weeks = 6) {
    const unit = await this.prisma.serviceUnit.findFirst({
      where: { churchId, departmentCode: 'USHERING', isActive: true },
      select: { id: true, name: true },
    });
    if (!unit) {
      return { source: 'ushering' as const, serviceUnitId: null, serviceUnitName: null, weeks: [] };
    }

    const since = weekStartUtc(new Date());
    since.setUTCDate(since.getUTCDate() - weeks * 7);

    const records = await this.prisma.usheringWeeklyHeadcount.findMany({
      where: { churchId, serviceUnitId: unit.id, weekStart: { gte: since } },
      orderBy: { weekStart: 'asc' },
    });

    return {
      source: 'ushering' as const,
      serviceUnitId: unit.id,
      serviceUnitName: unit.name,
      weeks: records.map((r) => ({
        period: r.weekStart.toISOString().slice(0, 10),
        male: r.male,
        female: r.female,
        babies: r.babies,
        children: r.children,
        totalAttendees: r.totalAttendees,
        present: r.totalAttendees,
        absent: 0,
        rate: r.totalAttendees > 0 ? 1 : 0,
      })),
    };
  }

  async lookupMemberByContact(
    actor: AuthUser,
    churchId: string,
    input: { email?: string; phone?: string },
    ip?: string | null,
  ) {
    const email = input.email?.trim().toLowerCase() || null;
    const phoneNorm = normalizeOptionalUkPhone(input.phone);
    if (!email && !phoneNorm) {
      throw new BadRequestException('Provide email or phone to look up');
    }

    let member: {
      id: string;
      firstName: string;
      lastName: string;
      email: string | null;
      workEmail: string | null;
      phone: string | null;
      cellPhone: string | null;
      homePhone: string | null;
      workPhone: string | null;
      userId: string | null;
    } | null = null;

    if (email) {
      member = await this.prisma.member.findFirst({
        where: {
          churchId,
          deletedAt: null,
          OR: [
            { email: { equals: email, mode: 'insensitive' } },
            { workEmail: { equals: email, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          workEmail: true,
          phone: true,
          cellPhone: true,
          homePhone: true,
          workPhone: true,
          userId: true,
        },
      });
    }
    if (!member && phoneNorm) {
      const conflicts = await this.contactIdentity.findConflicts(churchId, {
        phones: [phoneNorm],
      });
      const hit = conflicts.find((c) => c.kind === 'member');
      if (hit) {
        member = await this.prisma.member.findFirst({
          where: { id: hit.id, churchId, deletedAt: null },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            workEmail: true,
            phone: true,
            cellPhone: true,
            homePhone: true,
            workPhone: true,
            userId: true,
          },
        });
      }
    }

    await this.securityAudit.append({
      churchId,
      actorId: actor.userId,
      action: 'MEMBER_CONTACT_LOOKUP',
      targetType: 'Member',
      targetId: member?.id ?? null,
      ip: ip ?? undefined,
      metadata: {
        found: Boolean(member),
        hadEmail: Boolean(email),
        hadPhone: Boolean(phoneNorm),
      },
    });

    if (!member) {
      return { found: false as const };
    }

    const phones = [
      member.phone,
      member.cellPhone,
      member.homePhone,
      member.workPhone,
    ].filter((p): p is string => Boolean(p?.trim()));

    return {
      found: true as const,
      memberId: member.id,
      firstName: member.firstName,
      lastName: member.lastName,
      email: (member.email ?? member.workEmail)?.trim() ?? null,
      phones,
      userId: member.userId,
      hasLogin: Boolean(member.userId),
    };
  }
}
