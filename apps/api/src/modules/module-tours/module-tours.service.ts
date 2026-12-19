import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  MODULE_TOUR_IDS,
  MODULE_TOUR_VERSIONS,
  isModuleTourId,
  type ModuleTourId,
} from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';

@Injectable()
export class ModuleToursService {
  constructor(private readonly prisma: PrismaService) {}

  listProgress(userId: string, churchId: string) {
    return this.prisma.userModuleTourProgress.findMany({
      where: { userId, churchId },
      select: { tourId: true, seenVersion: true, status: true, updatedAt: true },
    });
  }

  async upsertProgress(
    userId: string,
    churchId: string,
    tourId: string,
    body: { status: 'completed' | 'dismissed'; version: number },
  ) {
    if (!isModuleTourId(tourId)) {
      throw new BadRequestException('Unknown tour id');
    }
    const expected = MODULE_TOUR_VERSIONS[tourId as ModuleTourId];
    if (body.version !== expected) {
      throw new BadRequestException(`Tour version must be ${expected}`);
    }
    if (body.status !== 'completed' && body.status !== 'dismissed') {
      throw new BadRequestException('Invalid status');
    }

    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { id: true },
    });
    if (!church) throw new NotFoundException('Church not found');

    const scopedUser = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      select: { id: true },
    });
    if (!scopedUser) {
      throw new ForbiddenException('User is not active in this church workspace');
    }

    return this.prisma.userModuleTourProgress.upsert({
      where: {
        userId_churchId_tourId: { userId, churchId, tourId },
      },
      create: {
        userId,
        churchId,
        tourId,
        seenVersion: body.version,
        status: body.status,
      },
      update: {
        seenVersion: body.version,
        status: body.status,
      },
      select: { tourId: true, seenVersion: true, status: true, updatedAt: true },
    });
  }

  catalog() {
    return {
      tourIds: MODULE_TOUR_IDS,
      versions: MODULE_TOUR_VERSIONS,
    };
  }
}