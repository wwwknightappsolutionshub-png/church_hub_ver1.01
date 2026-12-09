import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ModuleGrantsService } from './module-grants.service';

describe('ModuleGrantsService tenant scope', () => {
  const prisma = {
    moduleAccessGrant: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    user: { findFirst: jest.fn(), findMany: jest.fn() },
    serviceUnit: { findFirst: jest.fn(), findMany: jest.fn() },
  };
  const moduleAccess = {
    resolveContext: jest.fn(),
    isChurchStaff: jest.fn().mockReturnValue(false),
    resolveOversightUnitIds: jest.fn(),
    isCellBranchWorkspaceUser: jest.fn(),
    isProvincialPastor: jest.fn(),
  };
  const audit = { append: jest.fn() };
  const service = new ModuleGrantsService(prisma as never, moduleAccess as never, audit as never);

  beforeEach(() => jest.clearAllMocks());

  it('rejects an email that is not an active user in this church', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.upsert('church-a', 'admin-a', {
        subjectType: 'EMAIL',
        subjectKey: 'other@church-b.test',
        moduleKey: '/dashboard/establishment',
        effect: 'ALLOW',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: 'church-a' }),
      }),
    );
    expect(prisma.moduleAccessGrant.create).not.toHaveBeenCalled();
  });

  it('stores the same-church user id and never a privileged module', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'user-b' });
    prisma.moduleAccessGrant.findFirst.mockResolvedValue(null);
    prisma.moduleAccessGrant.count.mockResolvedValue(0);
    prisma.moduleAccessGrant.create.mockImplementation(async ({ data }) => ({ ...data, id: 'grant-1' }));
    await service.upsert('church-a', 'admin-a', {
      subjectType: 'EMAIL',
      subjectKey: 'member@church-a.test',
      moduleKey: '/dashboard/lounge',
      effect: 'ALLOW',
    });
    expect(prisma.moduleAccessGrant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ churchId: 'church-a', subjectKey: 'user-b' }),
      }),
    );
    await expect(
      service.upsert('church-a', 'admin-a', {
        subjectType: 'LEADER_ROLE',
        subjectKey: 'ADMIN',
        moduleKey: '/dashboard/staff',
        effect: 'ALLOW',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to delete a grant that belongs to another church', async () => {
    prisma.moduleAccessGrant.findFirst.mockResolvedValue(null);
    await expect(service.remove('church-a', 'admin-a', 'grant-b')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.moduleAccessGrant.findFirst).toHaveBeenCalledWith({
      where: { id: 'grant-b', churchId: 'church-a' },
    });
    expect(prisma.moduleAccessGrant.deleteMany).not.toHaveBeenCalled();
  });

  it('does not apply a denial to church admin or pastor', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ userId: 'admin-a', churchId: 'church-a', userRoles: ['ADMIN'] });
    moduleAccess.isChurchStaff.mockReturnValue(true);
    prisma.moduleAccessGrant.findMany.mockResolvedValue([
      { subjectType: 'EMAIL', subjectKey: 'admin-a', moduleKey: '/dashboard/lounge', effect: 'DENY' },
    ]);
    await expect(service.decision('admin-a', 'church-a')).resolves.toEqual({ allow: [], deny: [] });
  });
});
