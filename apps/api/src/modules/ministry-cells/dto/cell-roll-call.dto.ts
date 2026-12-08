import { z } from 'zod';
import { assertCellMeetingSaturday } from '../cell-meeting-date.util';

const RollCallStatusSchema = z.enum(['PRESENT', 'ABSENT', 'EXCUSED']);

export const UpsertCellRollCallSchema = z
  .object({
    meetingDate: z
      .string()
      .trim()
      .min(1)
      .superRefine((val, ctx) => {
        try {
          assertCellMeetingSaturday(val);
        } catch (e) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: e instanceof Error ? e.message : 'Invalid meeting date',
          });
        }
      }),
    entries: z
      .array(
        z.object({
          memberId: z.string().uuid(),
          status: RollCallStatusSchema,
        }),
      )
      .min(1),
  })
  .strict();

export type UpsertCellRollCallInput = z.infer<typeof UpsertCellRollCallSchema>;