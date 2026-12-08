import { z } from 'zod';

export const DeputyRemovalRequestSchema = z.object({
  reason: z.string().max(500).optional(),
});

export type DeputyRemovalRequestInput = z.infer<typeof DeputyRemovalRequestSchema>;