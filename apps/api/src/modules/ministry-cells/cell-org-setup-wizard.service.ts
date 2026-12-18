import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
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

    await this.prisma.$transaction(async (tx) => {
      const existingUnits = await tx.cellOrgUnit.count({ where: { churchId } });
      if (existingUnits > 0) {
        throw new BadRequestException('Org units already exist');
      }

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

        const provinceForUnit =
          node.levelKey === 'province'
            ? cellProvinceId
            : this.resolveProvinceIdForNode(node, draft.nodes, clientToProvinceId);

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
            cellProvinceId: provinceForUnit,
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

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_SETUP_WIZARD_PUBLISHED',
      targetType: 'CellOrgMigration',
      targetId: pending.id,
    });

    return this.hierarchy.getTree(user, churchId);
  }

  private resolveProvinceIdForNode(
    node: CellOrgSetupWizardNode,
    all: CellOrgSetupWizardNode[],
    provinceByClient: Map<string, string>,
  ): string | null {
    let current: CellOrgSetupWizardNode | undefined = node;
    const byKey = new Map(all.map((n) => [n.clientKey, n]));
    const seen = new Set<string>();
    while (current && !seen.has(current.clientKey)) {
      seen.add(current.clientKey);
      if (current.levelKey === 'province') {
        return (
          current.cellProvinceId ??
          provinceByClient.get(current.clientKey) ??
          null
        );
      }
      current = current.parentClientKey
        ? byKey.get(current.parentClientKey)
        : undefined;
    }
    return null;
  }

  private sortNodesForCreate(nodes: CellOrgSetupWizardNode[]): CellOrgSetupWizardNode[] {
    const order: Record<CellOrgLevelKey, number> = { province: 0, district: 1, zone: 2 };
    return [...nodes].sort(
      (a, b) => order[a.levelKey as CellOrgLevelKey] - order[b.levelKey as CellOrgLevelKey],
    );
  }
}