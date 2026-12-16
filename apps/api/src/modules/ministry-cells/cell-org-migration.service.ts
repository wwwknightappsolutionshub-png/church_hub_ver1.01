import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import {
  DEFAULT_CELL_ORG_LADDER,
  MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY,
  parseMinistryCellsOrgFromSettings,
} from '@church-hub/shared-types';

type MigrationSnapshot = {
  version: 1;
  provinces: Array<{
    provinceId: string;
    provinceName: string;
    districtName: string;
    zoneName: string;
    branchIds: string[];
  }>;
};

@Injectable()
export class CellOrgMigrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly hierarchy: CellOrgHierarchyService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  private async assertOrgAdmin(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new BadRequestException('Workspace mismatch');
    }
    await this.access.assertLeadership(user, churchId);
  }

  async proposeDefault(user: AuthUser, churchId: string) {
    await this.assertOrgAdmin(user, churchId);
    await this.access.assertModuleEnabled(churchId);

    const settings = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(settings?.settings);
    if (org.enabled) {
      throw new BadRequestException('Org hierarchy is already enabled');
    }

    const existingPending = await this.prisma.cellOrgMigration.findFirst({
      where: { churchId, status: 'PENDING' },
    });
    if (existingPending) {
      return { migrationId: existingPending.id, status: existingPending.status };
    }

    const provinces = await this.prisma.cellProvince.findMany({
      where: { churchId },
      include: { branches: { select: { id: true } } },
      orderBy: { name: 'asc' },
    });
    if (!provinces.length) {
      throw new BadRequestException('Create at least one province before migrating');
    }

    const snapshot: MigrationSnapshot = {
      version: 1,
      provinces: provinces.map((p) => ({
        provinceId: p.id,
        provinceName: p.name,
        districtName: `${p.name} District`,
        zoneName: `${p.name} Zone`,
        branchIds: p.branches.map((b) => b.id),
      })),
    };

    const row = await this.prisma.cellOrgMigration.create({
      data: {
        id: randomUUID(),
        churchId,
        status: 'PENDING',
        snapshot,
        createdByUserId: user.userId,
      },
    });

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_MIGRATION_PROPOSED',
      targetType: 'CellOrgMigration',
      targetId: row.id,
    });

    return { migrationId: row.id, status: row.status, snapshot };
  }

  async approve(user: AuthUser, churchId: string, migrationId: string) {
    await this.assertOrgAdmin(user, churchId);
    await this.access.assertModuleEnabled(churchId);

    const migration = await this.prisma.cellOrgMigration.findFirst({
      where: { id: migrationId, churchId, status: 'PENDING' },
    });
    if (!migration) throw new NotFoundException('Pending migration not found');

    const snapshot = migration.snapshot as MigrationSnapshot;
    if (!snapshot?.provinces?.length) {
      throw new BadRequestException('Invalid migration snapshot');
    }

    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const ladder =
      parseMinistryCellsOrgFromSettings(church?.settings).ladder ?? DEFAULT_CELL_ORG_LADDER;
    const zoneEnabled = ladder.levels.some((l) => l.key === 'zone' && l.enabled);
    const hasBranches = snapshot.provinces.some((p) => p.branchIds.length > 0);
    if (hasBranches && !zoneEnabled) {
      throw new BadRequestException('Enable the zone level before migrating cells into the tree');
    }

    await this.prisma.$transaction(async (tx) => {
      const hasUnits = await tx.cellOrgUnit.count({ where: { churchId } });
      if (hasUnits > 0) {
        throw new BadRequestException('Org units already exist; migration already applied');
      }

      for (const block of snapshot.provinces) {
        const province = await tx.cellProvince.findFirst({
          where: { id: block.provinceId, churchId },
          select: { id: true, name: true, leaderUserId: true },
        });
        if (!province) continue;

        const provinceUnitId = randomUUID();
        await tx.cellOrgUnit.create({
          data: {
            id: provinceUnitId,
            churchId,
            levelKey: 'PROVINCE',
            name: province.name,
            leaderUserId: province.leaderUserId,
            cellProvinceId: province.id,
          },
        });

        let parentId = provinceUnitId;
        const districtEnabled = ladder.levels.some((l) => l.key === 'district' && l.enabled);
        const zoneEnabled = ladder.levels.some((l) => l.key === 'zone' && l.enabled);

        if (districtEnabled) {
          const districtId = randomUUID();
          await tx.cellOrgUnit.create({
            data: {
              id: districtId,
              churchId,
              levelKey: 'DISTRICT',
              name: block.districtName,
              parentId,
            },
          });
          parentId = districtId;
        }

        let zoneId: string | null = null;
        if (zoneEnabled) {
          zoneId = randomUUID();
          await tx.cellOrgUnit.create({
            data: {
              id: zoneId,
              churchId,
              levelKey: 'ZONE',
              name: block.zoneName,
              parentId,
            },
          });
        }

        if (zoneId && block.branchIds.length) {
          await tx.cellBranch.updateMany({
            where: { churchId, id: { in: block.branchIds } },
            data: { zoneOrgUnitId: zoneId },
          });
        }
      }

      const approved = await tx.cellOrgMigration.updateMany({
        where: { id: migrationId, churchId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          approvedByUserId: user.userId,
          resolvedAt: new Date(),
        },
      });
      if (approved.count !== 1) throw new NotFoundException('Pending migration not found');

      await tx.cellOrgMigration.updateMany({
        where: { churchId, status: 'PENDING', id: { not: migrationId } },
        data: { status: 'REJECTED', resolvedAt: new Date(), approvedByUserId: user.userId },
      });
    });

    await this.hierarchy.setHierarchyEnabled(churchId, true);

    const settings =
      church?.settings && typeof church.settings === 'object' && !Array.isArray(church.settings)
        ? { ...(church.settings as Record<string, unknown>) }
        : {};
    if (!settings[MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]) {
      await this.prisma.church.update({
        where: { id: churchId },
        data: {
          settings: {
            ...settings,
            [MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]: DEFAULT_CELL_ORG_LADDER,
          },
        },
      });
    }

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_MIGRATION_APPROVED',
      targetType: 'CellOrgMigration',
      targetId: migrationId,
    });

    return this.hierarchy.getTree(user, churchId);
  }

  async reject(user: AuthUser, churchId: string, migrationId: string) {
    await this.assertOrgAdmin(user, churchId);
    const updated = await this.prisma.cellOrgMigration.updateMany({
      where: { id: migrationId, churchId, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        approvedByUserId: user.userId,
        resolvedAt: new Date(),
      },
    });
    if (updated.count !== 1) throw new NotFoundException('Pending migration not found');

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_MIGRATION_REJECTED',
      targetType: 'CellOrgMigration',
      targetId: migrationId,
    });

    return { ok: true };
  }
}