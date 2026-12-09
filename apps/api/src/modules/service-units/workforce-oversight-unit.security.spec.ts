import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkforceOversightService } from './workforce-oversight.service';

describe('Workforce oversight unit scope (IDOR)', () => {
  const prisma = {
    serviceUnit: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'unit-a', name: 'Music' },
        { id: 'workforce', name: 'Workforce' },
      ]),
    },
  };
  const moduleAccess = { resolveContext: jest.fn(), resolveOversightUnitIds: jest.fn() };
  const reportingAssignments = {
    assignedUnitsForMember: jest.fn().mockResolvedValue([{ id: 'unit-a', name: 'Music' }]),
  };
  const service = new WorkforceOversightService(
    prisma as never,
    moduleAccess as never,
    { listTemplates: jest.fn() } as never,
    { resolveForChurch: jest.fn() } as never,
    reportingAssignments as never,
  );

  it('rejects a non-uuid unitId filter', async () => {
    await expect(
      service.resolveReportingScope('church-a', { memberId: 'member-a', unitId: 'not-a-uuid' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a unit outside the leader assignment scope', async () => {
    await expect(
      service.resolveReportingScope('church-a', {
        memberId: 'member-a',
        unitId: '00000000-0000-4000-8000-0000000000bb',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('uses assignment-backed units for leaders', async () => {
    const scope = await service.resolveReportingScope('church-a', { memberId: 'member-a' });
    expect(scope.units.map((unit) => unit.id)).toEqual(['unit-a']);
  });

  it('rejects church staff unitId outside tenant reporting catalog', async () => {
    await expect(
      service.resolveReportingScope('church-a', { churchStaff: true, unitId: '00000000-0000-4000-8000-000000000099' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not load church-wide follow-up metrics for assignment-scoped analytics', async () => {
    const followUpGroupBy = jest.fn();
    const pipelineResolve = jest.fn();
    const prismaScoped = {
      serviceUnit: {
        findMany: jest.fn().mockResolvedValue([{ id: 'unit-a', name: 'Music' }]),
      },
      attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
      serviceUnitWeeklyReport: { findMany: jest.fn().mockResolvedValue([]) },
      serviceUnitMember: { findMany: jest.fn().mockResolvedValue([]) },
      followUp: { groupBy: followUpGroupBy },
      serviceUnitAttendance: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const scopedService = new WorkforceOversightService(
      prismaScoped as never,
      moduleAccess as never,
      { listTemplates: jest.fn() } as never,
      { resolveForChurch: pipelineResolve } as never,
      reportingAssignments as never,
    );
    const from = new Date('2026-01-01T00:00:00.000Z');
    const to = new Date('2026-02-01T00:00:00.000Z');
    await scopedService.analytics('church-a', from, to, ['unit-a']);
    expect(followUpGroupBy).not.toHaveBeenCalled();
    expect(pipelineResolve).not.toHaveBeenCalled();
  });
});