import { z } from 'zod';
import { optionalUkPostcodeSchema } from './validation';

export const PatchCellMembershipLeadSchema = z
  .object({
    contactPostcode: optionalUkPostcodeSchema.optional(),
    contactAddressLine: z.string().max(500).optional(),
    wsfCellBranchId: z.string().uuid().nullable().optional(),
  })
  .strict();

export type PatchCellMembershipLeadInput = z.infer<typeof PatchCellMembershipLeadSchema>;

export const AssignCellMembershipLeadSchema = z.object({
  branchId: z.string().uuid(),
});

export type AssignCellMembershipLeadInput = z.infer<typeof AssignCellMembershipLeadSchema>;