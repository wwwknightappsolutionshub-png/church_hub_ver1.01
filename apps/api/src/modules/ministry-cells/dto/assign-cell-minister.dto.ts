import { z } from 'zod';

export const AssignCellMinisterSchema = z.object({
  leaderUserId: z.string().uuid(),
});

export type AssignCellMinisterInput = z.infer<typeof AssignCellMinisterSchema>;

export const PokeCellMemberSchema = z.object({
  memberId: z.string().uuid(),
  channels: z
    .object({
      email: z.boolean().optional(),
      whatsapp: z.boolean().optional(),
      inApp: z.boolean().optional(),
    })
    .optional(),
});

export type PokeCellMemberInput = z.infer<typeof PokeCellMemberSchema>;