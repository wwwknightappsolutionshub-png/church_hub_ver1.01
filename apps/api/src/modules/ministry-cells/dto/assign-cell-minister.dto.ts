import { z } from 'zod';

export const AssignCellMinisterSchema = z
  .object({
    leaderUserId: z.string().uuid().optional(),
    memberId: z.string().uuid().optional(),
  })
  .refine((d) => Boolean(d.leaderUserId || d.memberId), {
    message: 'leaderUserId or memberId is required',
  })
  .refine((d) => !(d.leaderUserId && d.memberId), {
    message: 'Provide only one of leaderUserId or memberId',
  });

export type AssignCellMinisterInput = z.infer<typeof AssignCellMinisterSchema>;

export const ProvisionCellLeadershipLoginSchema = z.object({
  memberId: z.string().uuid(),
});

export type ProvisionCellLeadershipLoginInput = z.infer<typeof ProvisionCellLeadershipLoginSchema>;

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