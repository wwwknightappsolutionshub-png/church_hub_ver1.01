import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { WsfConnectService } from './wsf-connect.service';
import type { MinistryCellsResolved } from './ministry-cells-access.service';

describe('WSF Connect security', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const wsfAdmin = { userId: 'wsf-admin', churchId: churchA, roles: ['WSF_ADMIN'] };
  const stranger = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const hubCtx: MinistryCellsResolved = {
    role: 'wsfAdmin',
    isDeputy: false,
    isOrgAssistant: false,
    deputyRole: null,
    leaderBranchId: null,
    leaderProvinceId: null,
    leaderOrgUnitId: null,
    deputyBranchIds: [],
    deputyProvinceIds: [],
    hubOrgRole: null,
    orgHierarchyEnabled: true,
    scopedZoneOrgUnitIds: [],
  };

  function serviceWithAccess(assertLeadership: jest.Mock, assertBranchAccess: jest.Mock, assertCanAccess: jest.Mock) {
    const prisma = {
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'branch-1', name: 'Alpha', leaderUserId: 'leader-1', provinceId: 'prov-1' }]),
        findFirst: jest.fn(),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'leader-1',
            firstName: 'Lee',
            lastName: 'Cell',
            email: 'lee@example.com',
            isActive: true,
            roles: [],
          },
        ]),
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; churchId?: string } }) => {
          if (where.churchId === churchB) return Promise.resolve(null);
          if (where.id === wsfAdmin.userId) {
            return Promise.resolve({
              id: wsfAdmin.userId,
              firstName: 'Sec',
              lastName: 'Retary',
              email: 'wsf@example.com',
            });
          }
          return Promise.resolve(null);
        }),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
      cellWorkforceContact: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn() },
      cellProvince: { findMany: jest.fn().mockResolvedValue([]) },
      cellOrgUnit: { findMany: jest.fn().mockResolvedValue([]) },
      conversation: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      conversationMessage: { findMany: jest.fn(), create: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
      notification: { create: jest.fn() },
    };
    const access = {
      assertCanAccess,
      assertLeadership,
      assertBranchAccess,
      resolveRole: jest.fn().mockResolvedValue(hubCtx),
    };
    const email = { send: jest.fn() };
    const sms = {};
    return {
      service: new WsfConnectService(prisma as never, access as never, email as never, sms as never),
      prisma,
      access,
    };
  }

  it('rejects opening a thread with yourself', async () => {
    const assertCanAccess = jest.fn().mockResolvedValue(hubCtx);
    const { service } = serviceWithAccess(
      jest.fn(),
      jest.fn(),
      assertCanAccess,
    );
    await expect(service.openThread(wsfAdmin as never, churchA, wsfAdmin.userId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects hub openThread when recipient is outside the scoped allow-list', async () => {
    const assertCanAccess = jest.fn().mockResolvedValue(hubCtx);
    const { service } = serviceWithAccess(
      jest.fn(),
      jest.fn(),
      assertCanAccess,
    );
    await expect(service.openThread(wsfAdmin as never, churchA, stranger)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assignContact enforces branch access before upsert', async () => {
    const assertLeadership = jest.fn().mockResolvedValue(hubCtx);
    const assertBranchAccess = jest.fn().mockRejectedValue(new ForbiddenException('out of scope'));
    const assertCanAccess = jest.fn().mockResolvedValue(hubCtx);
    const { service } = serviceWithAccess(assertLeadership, assertBranchAccess, assertCanAccess);

    await expect(
      service.assignContact(wsfAdmin as never, churchA, 'branch-other', 'leader-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(assertBranchAccess).toHaveBeenCalledWith(wsfAdmin, churchA, 'branch-other');
    expect(assertLeadership).toHaveBeenCalled();
  });

  it('replyAccess stays hidden for JWT church mismatch (IDOR guard)', async () => {
    const assertCanAccess = jest.fn();
    const { service } = serviceWithAccess(jest.fn(), jest.fn(), assertCanAccess);
    await expect(service.replyAccess(wsfAdmin as never, churchB)).resolves.toEqual({
      show: false,
      canAssign: false,
    });
    expect(assertCanAccess).not.toHaveBeenCalled();
  });
});