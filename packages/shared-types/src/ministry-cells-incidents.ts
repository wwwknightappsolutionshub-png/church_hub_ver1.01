import { z } from 'zod';

export const CELL_INCIDENT_KINDS = ['EVENT', 'WELFARE'] as const;
export type CellIncidentKind = (typeof CELL_INCIDENT_KINDS)[number];

export const CELL_INCIDENT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type CellIncidentPriority = (typeof CELL_INCIDENT_PRIORITIES)[number];

export const SubmitCellIncidentSchema = z
  .object({
    kind: z.enum(CELL_INCIDENT_KINDS),
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().min(1).max(4000),
    severity: z.enum(CELL_INCIDENT_PRIORITIES).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'WELFARE' && !data.severity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Priority is required for welfare requests',
        path: ['severity'],
      });
    }
  });

export type SubmitCellIncidentInput = z.infer<typeof SubmitCellIncidentSchema>;