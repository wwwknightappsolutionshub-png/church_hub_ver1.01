import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES,
  PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES,
  ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES,
} from '@church-hub/shared-types';

export async function assertProvincialLeaderEligible(
  prisma: PrismaService,
  churchId: string,
  leaderUserId: string,
  excludeProvinceId?: string,
) {
  const user = await prisma.user.findFirst({
    where: {
      id: leaderUserId,
      churchId,
      isActive: true,
      roles: {
        some: { role: { name: { in: [...PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES] } } },
      },
    },
    select: { id: true },
  });
  if (!user) {
    throw new BadRequestException(
      'Province leader must be an active user with Provincial Minister or legacy Provincial Leader role',
    );
  }
  const taken = await prisma.cellProvince.findFirst({
    where: {
      churchId,
      leaderUserId,
      ...(excludeProvinceId ? { id: { not: excludeProvinceId } } : {}),
    },
    select: { id: true, name: true },
  });
  if (taken) {
    throw new BadRequestException(
      `This user already leads province "${taken.name}". One user may lead only one province.`,
    );
  }
}

export async function assertDistrictLeaderEligible(
  prisma: PrismaService,
  churchId: string,
  leaderUserId: string,
) {
  const user = await prisma.user.findFirst({
    where: {
      id: leaderUserId,
      churchId,
      isActive: true,
      roles: {
        some: { role: { name: { in: [...DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES] } } },
      },
    },
    select: { id: true },
  });
  if (!user) {
    throw new BadRequestException(
      'District minister must be an active user with WSF District Minister role',
    );
  }
}

export async function assertZonalLeaderEligible(
  prisma: PrismaService,
  churchId: string,
  leaderUserId: string,
) {
  const user = await prisma.user.findFirst({
    where: {
      id: leaderUserId,
      churchId,
      isActive: true,
      roles: {
        some: { role: { name: { in: [...ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES] } } },
      },
    },
    select: { id: true },
  });
  if (!user) {
    throw new BadRequestException(
      'Zonal minister must be an active user with WSF Zonal Minister role',
    );
  }
}