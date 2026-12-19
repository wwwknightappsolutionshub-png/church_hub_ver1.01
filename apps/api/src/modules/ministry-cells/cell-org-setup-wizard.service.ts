import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import {
  CellOrgLadderSchema,
  CellOrgSetupWizardDraftSchema,
  DEFAULT_CELL_ORG_LADDER,
  MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY,
  orgLadderHasEnabledLevel,
  levelKeyToPrisma,
  parseMinistryCellsOrgFromSettings,
  sanitizeUkPostcode,
  type CellOrgLevelKey,
  type CellOrgSetupWizardContextDto,
  type CellOrgSetupWizardDraft,
  type CellOrgSetupWizardNode,
} from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { isMinistryCellsOrgConfigurator } from './cell-hub-scope.util';
import { GeoService } from '../geo/geo.service';
import { syncWsfOrgMinisterRolesForUser } from './cell-org-minister-role.util';

function isWizardSnapshot(raw: unknown): raw is CellOrgSetupWizardDraft {
  const parsed = CellOrgSetupWizardDraftSchema.safeParse(raw);
  return parsed.success;
}

@Injectable()
export class CellOrgSetupWizardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly hierarchy: CellOrgHierarchyService,
    private readonly securityAudit: SecurityAuditService,
    private readonly geo: GeoService,
  ) {}

  private async assertConfigurator(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.access.resolveRole(user, churchId);
    if (!isMinistryCellsOrgConfigurator(ctx)) {
      throw new ForbiddenException('Org setup wizard requires church admin, pastor, or WSF admin');
    }
    await this.access.assertModuleEnabled(churchId);
    return ctx;
  }

  private enabledKeys(ladder: CellOrgSetupWizardDraft['ladder']) {
    return new Set(
      ladder.levels.filter((l) => l.enabled).map((l) => l.key as CellOrgLevelKey),
    );
  }

  private async defaultDraft(churchId: string): Promise<CellOrgSetupWizardDraft> {
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(church?.settings);
    const provinces = await this.prisma.cellProvince.findMany({
      where: { churchId },
      select: { id: true, name: true, leaderUserId: true },
      orderBy: { name: 'asc' },
    });
    const provinceEnabled = org.ladder.levels.some((l) => l.key === 'province' && l.enabled);
    return {
      version: 2,
      ladder: org.ladder,
      nodes: provinceEnabled
        ? provinces.map((p) => ({
        clientKey: `province-${p.id}`,
        levelKey: 'province' as const,
        name: p.name,
        parentClientKey: null,
        cellProvinceId: p.id,
        leaderUserId: p.leaderUserId,
        assistantUserIds: [],
        branchIds: [],
      }))
        : [],
    };
  }

  async getContext(user: AuthUser, churchId: string): Promise<CellOrgSetupWizardContextDto> {
    await this.access.assertCanAccess(user, churchId);
    const settings = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(settings?.settings);
    if (org.enabled) {
      return {
        enabled: true,
        draftId: null,
        draft: null,
        ladder: org.ladder,
        provinces: [],
        branches: [],
      };
    }

    const [provinces, branches, pending] = await Promise.all([
      this.prisma.cellProvince.findMany({
        where: { churchId },
        select: { id: true, name: true, leaderUserId: true, _count: { select: { branches: true } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cellBranch.findMany({
        where: { churchId },
        select: { id: true, name: true, provinceId: true, postcode: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.cellOrgMigration.findFirst({
        where: { churchId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    let draftId: string | null = null;
    let draft: CellOrgSetupWizardDraft | null = null;
    if (pending && isWizardSnapshot(pending.snapshot)) {
      draftId = pending.id;
      draft = pending.snapshot;
    } else if (!pending) {
      draft = await this.defaultDraft(churchId);
    }

    return {
      enabled: false,
      draftId,
      draft,
      ladder: draft?.ladder ?? org.ladder,
      provinces: provinces.map((p) => ({
        id: p.id,
        name: p.name,
        leaderUserId: p.leaderUserId,
        branchCount: p._count.branches,
      })),
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        provinceId: b.provinceId,
        postcode: b.postcode,
      })),
    };
  }

  async saveDraft(user: AuthUser, churchId: string, raw: unknown) {
    await this.assertConfigurator(user, churchId);
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(church?.settings);
    if (org.enabled) {
      throw new BadRequestException('Org hierarchy is already enabled');
    }

    const parsed = CellOrgSetupWizardDraftSchema.parse(raw);
    this.validateDraftStructure(parsed);
    await this.assertDraftTenantRefs(churchId, parsed);

    const existingV1 = await this.prisma.cellOrgMigration.findFirst({
      where: { churchId, status: 'PENDING' },
    });
    if (existingV1 && !isWizardSnapshot(existingV1.snapshot)) {
      await this.prisma.cellOrgMigration.updateMany({
        where: { id: existingV1.id, churchId, status: 'PENDING' },
        data: { status: 'REJECTED', resolvedAt: new Date(), approvedByUserId: user.userId },
      });
    }

    const pendingWizard = await this.prisma.cellOrgMigration.findFirst({
      where: { churchId, status: 'PENDING' },
    });

    let migrationId: string;
    if (pendingWizard && isWizardSnapshot(pendingWizard.snapshot)) {
      migrationId = pendingWizard.id;
      await this.prisma.cellOrgMigration.updateMany({
        where: { id: migrationId, churchId, status: 'PENDING' },
        data: { snapshot: parsed },
      });
    } else {
      migrationId = randomUUID();
      await this.prisma.cellOrgMigration.create({
        data: {
          id: migrationId,
          churchId,
          status: 'PENDING',
          snapshot: parsed,
          createdByUserId: user.userId,
        },
      });
    }

    await this.prisma.church.update({
      where: { id: churchId },
      data: {
        settings: {
          ...(church?.settings && typeof church.settings === 'object' && !Array.isArray(church.settings)
            ? (church.settings as Record<string, unknown>)
            : {}),
          [MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]: parsed.ladder,
        },
      },
    });

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_SETUP_WIZARD_DRAFT_SAVED',
      targetType: 'CellOrgMigration',
      targetId: migrationId,
    });

    return this.getContext(user, churchId);
  }

  private expectedParentLevel(
    child: CellOrgLevelKey,
    enabled: Set<CellOrgLevelKey>,
  ): CellOrgLevelKey | null {
    if (child === 'province') return null;
    if (child === 'district') return enabled.has('province') ? 'province' : null;
    if (child === 'zone') {
      if (enabled.has('district')) return 'district';
      if (enabled.has('province')) return 'province';
    }
    return null;
  }

  private async assertDraftTenantRefs(churchId: string, draft: CellOrgSetupWizardDraft) {
    const userIds = new Set<string>();
    const branchIds = new Set<string>();
    const provinceIds = new Set<string>();

    for (const node of draft.nodes) {
      if (node.leaderUserId) userIds.add(node.leaderUserId);
      for (const uid of node.assistantUserIds ?? []) userIds.add(uid);
      if (node.cellProvinceId) provinceIds.add(node.cellProvinceId);
      for (const bid of node.branchIds ?? []) branchIds.add(bid);
    }

    if (userIds.size) {
      const count = await this.prisma.user.count({
        where: { churchId, isActive: true, id: { in: [...userIds] } },
      });
      if (count !== userIds.size) {
        throw new BadRequestException('Draft references a leader or assistant outside this church');
      }
    }

    if (provinceIds.size) {
      const count = await this.prisma.cellProvince.count({
        where: { churchId, id: { in: [...provinceIds] } },
      });
      if (count !== provinceIds.size) {
        throw new BadRequestException('Draft links a province that does not belong to this church');
      }
    }

    if (branchIds.size) {
      const count = await this.prisma.cellBranch.count({
        where: { churchId, id: { in: [...branchIds] } },
      });
      if (count !== branchIds.size) {
        throw new BadRequestException('Draft assigns a cell branch that does not belong to this church');
      }
    }
  }

  /** Each legacy province can link to at most one draft province node; leaders cannot duplicate across provinces. */
  private async assertProvincePublishRules(churchId: string, draft: CellOrgSetupWizardDraft) {
    const provinceNodes = draft.nodes.filter((n) => n.levelKey === 'province');
    const linkedProvinceIds = new Set<string>();
    const leaderIds = new Set<string>();

    for (const node of provinceNodes) {
      if (node.cellProvinceId) {
        if (linkedProvinceIds.has(node.cellProvinceId)) {
          throw new BadRequestException(
            `Province "${node.name}" shares a link with another province row — each province can only appear once in the org tree.`,
          );
        }
        linkedProvinceIds.add(node.cellProvinceId);
      }
      if (node.leaderUserId) {
        if (leaderIds.has(node.leaderUserId)) {
          throw new BadRequestException(
            'The same person cannot be provincial leader for more than one province in this draft. Assign a different leader per province.',
          );
        }
        leaderIds.add(node.leaderUserId);

        const conflict = await this.prisma.cellProvince.findFirst({
          where: {
            churchId,
            leaderUserId: node.leaderUserId,
            ...(node.cellProvinceId ? { id: { not: node.cellProvinceId } } : {}),
          },
          select: { name: true },
        });
        if (conflict) {
          throw new BadRequestException(
            `This leader already leads province "${conflict.name}". Reassign them in Church Officers or pick another provincial leader.`,
          );
        }
      }
    }
  }

  private prismaUniquePublishMessage(error: Prisma.PrismaClientKnownRequestError): string {
    const target = Array.isArray(error.meta?.target)
      ? (error.meta.target as string[]).join(',')
      : String(error.meta?.target ?? '');
    if (target.includes('leaderUserId') || target.includes('churchId_leaderUserId')) {
      return 'This leader already leads another province. Assign a unique provincial leader per province.';
    }
    if (target.includes('cellProvinceId')) {
      return 'This province is already linked to an org unit (likely from a prior failed publish). Try publishing again; stale units are cleared automatically when hierarchy is not yet enabled.';
    }
    if (target.includes('churchId_name') && target.includes('cell_provinces')) {
      return 'A province with this name already exists in your church.';
    }
    return 'Could not publish org structure because of a duplicate record. Review provincial leaders and province names, then try again.';
  }

  /** Remove orphan org units left from a failed publish while hierarchy is still disabled. */
  private async clearStaleOrgUnitsForWizard(
    tx: Pick<
      PrismaService,
      | 'cellOrgUnit'
      | 'cellOrgUnitAssistant'
      | 'cellBranch'
    >,
    churchId: string,
  ) {
    const count = await tx.cellOrgUnit.count({ where: { churchId } });
    if (count === 0) return;

    await tx.cellBranch.updateMany({
      where: { churchId, zoneOrgUnitId: { not: null } },
      data: { zoneOrgUnitId: null },
    });
    await tx.cellOrgUnitAssistant.deleteMany({ where: { churchId } });

    for (let pass = 0; pass < 32; pass++) {
      const remaining = await tx.cellOrgUnit.count({ where: { churchId } });
      if (remaining === 0) return;
      const leafRows = await tx.cellOrgUnit.findMany({
        where: { churchId, children: { none: {} } },
        select: { id: true },
        take: 100,
      });
      if (!leafRows.length) {
        throw new BadRequestException(
          'Org units already exist and could not be reset automatically. Contact support before publishing again.',
        );
      }
      await tx.cellOrgUnit.deleteMany({
        where: { churchId, id: { in: leafRows.map((r) => r.id) } },
      });
    }
  }

  private validateDraftStructure(draft: CellOrgSetupWizardDraft) {
    const enabled = this.enabledKeys(draft.ladder);
    if (!draft.nodes.length) {
      return;
    }
    if (!orgLadderHasEnabledLevel(draft.ladder)) {
      throw new BadRequestException(
        'Enable at least one org level (Province, District, or Zone) before adding tree nodes',
      );
    }
    const byKey = new Map(draft.nodes.map((n) => [n.clientKey, n]));
    for (const node of draft.nodes) {
      if (!enabled.has(node.levelKey)) {
        throw new BadRequestException(`${node.levelKey} level is disabled in the ladder`);
      }
      const expectedParent = this.expectedParentLevel(node.levelKey, enabled);
      if (node.levelKey === 'province' && node.parentClientKey) {
        throw new BadRequestException('Province nodes cannot have a parent');
      }
      if (expectedParent === null && node.levelKey !== 'province') {
        if (node.parentClientKey) {
          throw new BadRequestException(`${node.levelKey} nodes must be top-level when ${node.levelKey} is the first enabled level`);
        }
      } else if (expectedParent !== null) {
        if (!node.parentClientKey) {
          throw new BadRequestException(`${node.levelKey} nodes require a parent`);
        }
        const parent = byKey.get(node.parentClientKey);
        if (!parent) throw new BadRequestException('Invalid parent reference in draft');
        if (parent.levelKey !== expectedParent) {
          throw new BadRequestException('Invalid parent level for org node');
        }
      }
      if (node.branchIds?.length && node.levelKey !== 'zone') {
        throw new BadRequestException('Only zone nodes can list cell branches');
      }
    }
    const siblingNames = new Map<string, Set<string>>();
    for (const node of draft.nodes) {
      const parentKey = node.parentClientKey ?? '__root__';
      const set = siblingNames.get(parentKey) ?? new Set<string>();
      const lower = node.name.toLowerCase();
      if (set.has(lower)) {
        throw new BadRequestException('Org unit names must be unique among siblings');
      }
      set.add(lower);
      siblingNames.set(parentKey, set);
    }
  }

  private async normalizeRefPostcode(
    level: CellOrgLevelKey,
    raw: string | null | undefined,
  ): Promise<string | null> {
    if (level === 'province' || raw === undefined) return null;
    if (raw === null || raw === '') return null;
    await this.geo.lookupPostcode(String(raw));
    return sanitizeUkPostcode(String(raw));
  }

  async publish(user: AuthUser, churchId: string) {
    await this.assertConfigurator(user, churchId);
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(church?.settings);
    if (org.enabled) {
      throw new BadRequestException('Org hierarchy is already enabled');
    }

    const pending = await this.prisma.cellOrgMigration.findFirst({
      where: { churchId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    if (!pending || !isWizardSnapshot(pending.snapshot)) {
      throw new BadRequestException('Complete the setup wizard and save a draft before publishing');
    }
    const draft: CellOrgSetupWizardDraft = CellOrgSetupWizardDraftSchema.parse(
      pending.snapshot,
    );
    if (!orgLadderHasEnabledLevel(draft.ladder)) {
      throw new BadRequestException(
        'Enable at least one org level and complete setup before publishing. With all levels off, cells stay on the legacy layout.',
      );
    }
    this.validateDraftStructure(draft);
    await this.assertDraftTenantRefs(churchId, draft);
    await this.assertProvincePublishRules(churchId, draft);

    const provinceEnabled = draft.ladder.levels.some((l) => l.key === 'province' && l.enabled);
    const provinceNodes = draft.nodes.filter((n) => n.levelKey === 'province');
    if (provinceEnabled) {
      if (!provinceNodes.length) {
        throw new BadRequestException(`Add at least one ${draft.ladder.levels.find((l) => l.key === 'province')?.label ?? 'province'} before publishing`);
      }
      for (const node of provinceNodes) {
        if (!node.cellProvinceId && !node.leaderUserId) {
          throw new BadRequestException(
            `Province "${node.name}" needs a leader (new provinces require a leader)`,
          );
        }
      }
    } else if (provinceNodes.length > 0) {
      throw new BadRequestException('Province level is disabled — remove province nodes from the draft');
    }

    for (const level of draft.ladder.levels) {
      if (!level.enabled) continue;
      const count = draft.nodes.filter((n) => n.levelKey === level.key).length;
      if (count === 0) {
        throw new BadRequestException(`Add at least one ${level.label} unit before publishing`);
      }
    }

    const assignedBranches = new Set<string>();
    for (const zone of draft.nodes.filter((n) => n.levelKey === 'zone')) {
      for (const id of zone.branchIds ?? []) {
        if (assignedBranches.has(id)) {
          throw new BadRequestException('A cell can only be assigned to one zone');
        }
        assignedBranches.add(id);
      }
    }

    const sorted = this.sortNodesForCreate(draft.nodes);

    try {
      await this.prisma.$transaction(async (tx) => {
      await this.clearStaleOrgUnitsForWizard(tx, churchId);

      const clientToUnitId = new Map<string, string>();
      const clientToProvinceId = new Map<string, string>();

      for (const node of sorted) {
        let cellProvinceId = node.cellProvinceId ?? null;
        if (node.levelKey === 'province') {
          if (cellProvinceId) {
            const existing = await tx.cellProvince.findFirst({
              where: { id: cellProvinceId, churchId },
              select: { id: true },
            });
            if (!existing) throw new BadRequestException('Linked province not found');
            clientToProvinceId.set(node.clientKey, cellProvinceId);
            await tx.cellProvince.updateMany({
              where: { id: cellProvinceId, churchId },
              data: {
                name: node.name,
                ...(node.leaderUserId ? { leaderUserId: node.leaderUserId } : {}),
              },
            });
          } else {
            const leaderUserId = node.leaderUserId!;
            const created = await tx.cellProvince.create({
              data: {
                churchId,
                name: node.name,
                leaderUserId,
              },
            });
            cellProvinceId = created.id;
            clientToProvinceId.set(node.clientKey, created.id);
          }
        }

        const parentId = node.parentClientKey
          ? (clientToUnitId.get(node.parentClientKey) ?? null)
          : null;
        const enabled = this.enabledKeys(draft.ladder);
        const expectedParent = this.expectedParentLevel(node.levelKey, enabled);
        if (expectedParent !== null && !parentId) {
          throw new BadRequestException('Invalid tree parent during publish');
        }

        const referencePostcode =
          node.levelKey === 'district' || node.levelKey === 'zone'
            ? await this.normalizeRefPostcode(node.levelKey, node.referencePostcode ?? null)
            : null;

        const unitId = randomUUID();
        await tx.cellOrgUnit.create({
          data: {
            id: unitId,
            churchId,
            parentId: node.levelKey === 'province' ? null : parentId,
            levelKey: levelKeyToPrisma(node.levelKey),
            name: node.name,
            leaderUserId: node.leaderUserId ?? null,
            referencePostcode,
            // cellProvinceId is unique per org unit — only the province-level row links the legacy province.
            cellProvinceId: node.levelKey === 'province' ? cellProvinceId : null,
          },
        });
        clientToUnitId.set(node.clientKey, unitId);

        if (
          node.assistantUserIds?.length &&
          node.levelKey !== 'zone' &&
          node.levelKey !== 'province'
        ) {
          await tx.cellOrgUnitAssistant.createMany({
            data: node.assistantUserIds.map((userId: string) => ({
              churchId,
              orgUnitId: unitId,
              userId,
            })),
          });
        }

        if (node.levelKey === 'zone' && node.branchIds?.length) {
          await tx.cellBranch.updateMany({
            where: { churchId, id: { in: node.branchIds } },
            data: { zoneOrgUnitId: unitId },
          });
        }
      }

      await tx.cellOrgMigration.updateMany({
        where: { id: pending.id, churchId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          approvedByUserId: user.userId,
          resolvedAt: new Date(),
        },
      });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException(this.prismaUniquePublishMessage(e));
      }
      throw e;
    }

    const settings =
      church?.settings && typeof church.settings === 'object' && !Array.isArray(church.settings)
        ? { ...(church.settings as Record<string, unknown>) }
        : {};
    await this.prisma.church.update({
      where: { id: churchId },
      data: {
        settings: {
          ...settings,
          [MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]: draft.ladder,
        },
      },
    });

    await this.hierarchy.setHierarchyEnabled(churchId, true);

    const leaderUserIds = new Set(
      draft.nodes.map((n) => n.leaderUserId).filter((id): id is string => Boolean(id)),
    );
    for (const leaderId of leaderUserIds) {
      await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, leaderId);
    }

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_SETUP_WIZARD_PUBLISHED',
      targetType: 'CellOrgMigration',
      targetId: pending.id,
    });

    return this.hierarchy.getTree(user, churchId);
  }

  private sortNodesForCreate(nodes: CellOrgSetupWizardNode[]): CellOrgSetupWizardNode[] {
    const order: Record<CellOrgLevelKey, number> = { province: 0, district: 1, zone: 2 };
    return [...nodes].sort(
      (a, b) => order[a.levelKey as CellOrgLevelKey] - order[b.levelKey as CellOrgLevelKey],
    );
  }
}