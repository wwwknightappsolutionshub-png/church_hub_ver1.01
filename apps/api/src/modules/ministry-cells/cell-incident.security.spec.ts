import { BadRequestException } from '@nestjs/common';
import { SubmitCellIncidentSchema } from '@church-hub/shared-types';
import { MinistryCellsService } from './ministry-cells.service';

describe('SubmitCellIncidentSchema', () => {
  it('rejects welfare without priority', () => {
    const parsed = SubmitCellIncidentSchema.safeParse({
      kind: 'WELFARE',
      title: 'Need',
      description: 'Details',
    });
    expect(parsed.success).toBe(false);
  });
});

describe('Cell incident reporting', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const branchA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function build() {
    const prisma = {
      cellIncident: {
        create: jest.fn().mockResolvedValue({
          id: 'inc-1',
          kind: 'EVENT',
          title: 'T',
          severity: 'MEDIUM',
          status: 'OPEN',
          createdAt: new Date(),
        }),
      },
    };
    const access = {
      assertBranchAccess: jest.fn().mockResolvedValue({ role: 'cellLeader', leaderBranchId: branchA }),
    };
    const securityAudit = { append: jest.fn() };
    const service = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      securityAudit as never,
      {} as never,
      {} as never,
    );
    return { service, prisma, access, securityAudit };
  }

  const user = { userId: 'u1', churchId: churchA } as never;

  it('welfare requires priority (severity)', async () => {
    const { service } = build();
    await expect(
      service.submitIncident(user, churchA, branchA, {
        kind: 'WELFARE',
        title: 'Help',
        description: 'Details',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('event stores default priority server-side without client severity', async () => {
    const { service, prisma, securityAudit } = build();
    await service.submitIncident(user, churchA, branchA, {
      kind: 'EVENT',
      title: 'Baptism',
      description: 'Three baptisms',
    });
    expect(prisma.cellIncident.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          churchId: churchA,
          branchId: branchA,
          kind: 'EVENT',
          severity: 'MEDIUM',
        }),
      }),
    );
    expect(securityAudit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CELL_INCIDENT_REPORTED', churchId: churchA }),
    );
  });
});