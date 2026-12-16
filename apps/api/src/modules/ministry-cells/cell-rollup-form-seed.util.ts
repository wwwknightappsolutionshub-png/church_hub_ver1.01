import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.module';

export const ROLLUP_CELL_FORM_DEFINITIONS = [
  {
    kind: 'MONTHLY_CELL_REPORT' as const,
    name: 'Monthly Cell Summary',
    description: 'Optional monthly cell rollup (included in zone weekly packages when submitted)',
    fields: [
      { key: 'monthHighlights', label: 'Month highlights', type: 'text' },
      { key: 'outreach', label: 'Outreach activity', type: 'text' },
    ],
  },
  {
    kind: 'QUARTERLY_CELL_REPORT' as const,
    name: 'Quarterly Cell Summary',
    description: 'Optional quarterly cell rollup (included in zone weekly packages when submitted)',
    fields: [
      { key: 'quarterGoals', label: 'Quarter goals progress', type: 'text' },
      { key: 'discipleship', label: 'Discipleship notes', type: 'text' },
    ],
  },
] as const;

/** Idempotent: ensures monthly/quarterly rollup forms exist for tenants that predated Phase 4 extensions. */
export async function ensureRollupCellFormKinds(
  prisma: Pick<PrismaService, 'cellFormDefinition'>,
  churchId: string,
) {
  const total = await prisma.cellFormDefinition.count({ where: { churchId } });
  if (total === 0) return;
  for (const def of ROLLUP_CELL_FORM_DEFINITIONS) {
    const has = await prisma.cellFormDefinition.count({
      where: { churchId, kind: def.kind },
    });
    if (has) continue;
    await prisma.cellFormDefinition.create({
      data: {
        churchId,
        kind: def.kind,
        name: def.name,
        description: def.description,
        fields: def.fields as Prisma.InputJsonValue,
      },
    });
  }
}