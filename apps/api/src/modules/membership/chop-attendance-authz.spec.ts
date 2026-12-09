import { canViewChopAttendanceAnalytics } from './chop-attendance-authz';

describe('canViewChopAttendanceAnalytics', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const memberId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const prisma = {
    user: { findFirst: jest.fn() },
    member: { findFirst: jest.fn() },
    workforceReportingAssignment: { count: jest.fn() },
    serviceUnitLeader: { count: jest.fn() },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.workforceReportingAssignment.count.mockResolvedValue(0);
    prisma.serviceUnitLeader.count.mockResolvedValue(0);
  });

  it('allows church admin and pastor', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: userId,
      roles: [{ role: { name: 'ADMIN' } }],
    });
    await expect(canViewChopAttendanceAnalytics(prisma as never, userId, churchId)).resolves.toBe(
      true,
    );
  });

  it('denies generic LEADER user role without unit leadership or reporting assignment', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: userId,
      roles: [{ role: { name: 'LEADER' } }],
    });
    prisma.member.findFirst.mockResolvedValue({ id: memberId });
    await expect(canViewChopAttendanceAnalytics(prisma as never, userId, churchId)).resolves.toBe(
      false,
    );
  });

  it('denies service unit leaders without admin or pastor role', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: userId,
      roles: [{ role: { name: 'MEMBER' } }],
    });
    prisma.member.findFirst.mockResolvedValue({ id: memberId });
    prisma.serviceUnitLeader.count.mockResolvedValue(1);
    await expect(canViewChopAttendanceAnalytics(prisma as never, userId, churchId)).resolves.toBe(
      false,
    );
  });
});