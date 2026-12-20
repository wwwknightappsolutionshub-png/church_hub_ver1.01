import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ServiceUnitsService } from './service-units.service';

function serviceForUnitAdmin() {
  const prisma = {
    serviceUnit: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'unit-1',
        churchId: 'church-1',
        name: 'Choir',
      }),
    },
    member: { findFirst: jest.fn(), findMany: jest.fn() },
    serviceUnitLeader: { findUnique: jest.fn(), upsert: jest.fn(), findMany: jest.fn() },
    serviceUnitMember: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const moduleAccess = {
    resolveContext: jest.fn().mockResolvedValue({
      userRoles: [],
      unitAdminUnitIds: ['unit-1'],
    }),
    canManageServiceUnit: jest.fn().mockReturnValue(true),
    canAssignUnitAdmin: jest.fn().mockReturnValue(false),
    canAssignUnitDeputies: jest.fn().mockReturnValue(true),
    canManageUnitLeaders: jest.fn().mockReturnValue(true),
  };
  const membership = { createMember: jest.fn() };
  const auth = { revokeRefreshTokensForUser: jest.fn() };
  const audit = { append: jest.fn() };
  const svc = new ServiceUnitsService(
    prisma as never,
    {} as never,
    moduleAccess as never,
    {} as never,
    membership as never,
    {} as never,
    {} as never,
    auth as never,
    audit as never,
    {} as never,
    {} as never,
  );
  return { svc, prisma, membership, auth, audit };
}

function serviceForChurchStaff() {
  const prisma = {
    serviceUnit: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'unit-1',
        churchId: 'church-1',
        name: 'Choir',
      }),
    },
    member: { findFirst: jest.fn(), findMany: jest.fn() },
    serviceUnitLeader: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    serviceUnitMember: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const moduleAccess = {
    resolveContext: jest.fn().mockResolvedValue({
      userRoles: ['ADMIN'],
      unitAdminUnitIds: [],
    }),
    canManageServiceUnit: jest.fn().mockReturnValue(true),
    canAssignUnitAdmin: jest.fn().mockReturnValue(true),
    canAssignUnitDeputies: jest.fn().mockReturnValue(true),
    canManageUnitLeaders: jest.fn().mockReturnValue(true),
  };
  const membership = { createMember: jest.fn() };
  const auth = { revokeRefreshTokensForUser: jest.fn() };
  const audit = { append: jest.fn() };
  const svc = new ServiceUnitsService(
    prisma as never,
    {} as never,
    moduleAccess as never,
    {} as never,
    membership as never,
    {} as never,
    {} as never,
    auth as never,
    audit as never,
    {} as never,
    {} as never,
  );
  return { svc, prisma, membership, auth, audit };
}

describe('service unit leadership assignment', () => {
  it('blocks a unit admin from creating a new church member while assigning a deputy', async () => {
    const { svc, membership } = serviceForUnitAdmin();
    await expect(
      svc.addLeader('user-1', 'church-1', 'unit-1', {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        deputyRole: 'ASSISTANT',
        isUnitAdmin: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(membership.createMember).not.toHaveBeenCalled();
  });

  it('blocks a unit admin from assigning themselves as volunteer unit admin', async () => {
    const { svc, membership } = serviceForUnitAdmin();
    await expect(
      svc.addLeader('user-1', 'church-1', 'unit-1', {
        memberId: '11111111-1111-4111-8111-111111111111',
        isUnitAdmin: true,
        role: 'LEADER',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(membership.createMember).not.toHaveBeenCalled();
  });

  it('blocks a unit admin from assigning a deputy who is not already in the unit', async () => {
    const { svc, prisma } = serviceForUnitAdmin();
    prisma.member.findFirst.mockResolvedValue({ id: '11111111-1111-4111-8111-111111111111' });
    prisma.serviceUnitMember.findFirst.mockResolvedValue(null);
    await expect(
      svc.addLeader('user-1', 'church-1', 'unit-1', {
        memberId: '11111111-1111-4111-8111-111111111111',
        deputyRole: 'ASSISTANT',
        isUnitAdmin: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.serviceUnitLeader.upsert).not.toHaveBeenCalled();
  });

  it('limits a unit admin roster to this unit and omits email and phone', async () => {
    const { svc, prisma } = serviceForUnitAdmin();
    prisma.serviceUnitMember.findMany.mockResolvedValue([
      {
        member: {
          id: 'm1',
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
        },
      },
    ]);
    const rows = await svc.listLeadershipRosterCandidates('user-1', 'church-1', 'unit-1');
    expect(rows).toEqual([
      {
        id: 'm1',
        firstName: 'Ada',
        lastName: 'Lovelace',
        hasEmail: true,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain('ada@example.com');
    expect(JSON.stringify(rows)).not.toContain('+447700900000');
  });

  it('rejects Unit Leader assign when roster member has no invite email (before DB write)', async () => {
    const memberId = '11111111-1111-4111-8111-111111111111';
    const { svc, prisma } = serviceForChurchStaff();
    prisma.member.findFirst
      .mockResolvedValueOnce({ id: memberId })
      .mockResolvedValueOnce({ email: null, workEmail: null });
    await expect(
      svc.addLeader('pastor-1', 'church-1', 'unit-1', {
        memberId,
        isUnitAdmin: true,
        role: 'LEADER',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.serviceUnitLeader.upsert).not.toHaveBeenCalled();
  });

});
