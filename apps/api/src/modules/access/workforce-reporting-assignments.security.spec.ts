import { NotFoundException } from '@nestjs/common';
import { WorkforceReportingAssignmentsService } from './workforce-reporting-assignments.service';

describe('WorkforceReportingAssignments IDOR', () => {
  const prisma: {
    member: { findFirst: jest.Mock };
    workforceReportingAssignment: { findMany: jest.Mock; deleteMany: jest.Mock; createMany: jest.Mock };
    serviceUnit: { findMany: jest.Mock };
    serviceUnitLeader: { findFirst: jest.Mock; findMany: jest.Mock };
    $transaction: jest.Mock;
  } = {
    member: { findFirst: jest.fn() },
    workforceReportingAssignment: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
    serviceUnit: { findMany: jest.fn().mockResolvedValue([{ id: 'unit-a', name: 'Music', isActive: true }]) },
    serviceUnitLeader: { findFirst: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma));
  const audit = { append: jest.fn() };
  const service = new WorkforceReportingAssignmentsService(prisma as never, audit as never);

  it('replace rejects a member outside the church', async () => {
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(service.replace('church-a', 'user-a', 'member-b', ['unit-a'])).rejects.toBeInstanceOf(NotFoundException);
  });

  it('replace rejects a unit outside assignable church units', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'member-a' });
    prisma.serviceUnitLeader.findFirst.mockResolvedValue({ isUnitAdmin: true, role: 'LEADER' });
    prisma.workforceReportingAssignment.findMany.mockResolvedValue([]);
    await expect(service.replace('church-a', 'user-a', 'member-a', ['foreign-unit'])).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});