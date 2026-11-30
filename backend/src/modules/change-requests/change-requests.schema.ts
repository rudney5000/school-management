import { z } from 'zod';
import { changeRequestStatusEnum } from '@/db/schema';
import { TARGETS, type TargetName } from './change-requests.targets';

export const createChangeRequestSchema = z
  .object({
    tableName: z.enum(Object.keys(TARGETS) as [TargetName, ...TargetName[]]),
    rowId: z.string().uuid(),
    // Checked field by field against the table's rules, by the service.
    changes: z.record(z.unknown()),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();

export const changeRequestsQuerySchema = z.object({
  subSchoolId: z.string().uuid().optional(),
  status: z.enum(changeRequestStatusEnum.enumValues).optional(),
});

export const changeTargetsQuerySchema = z.object({
  subSchoolId: z.string().uuid().optional(),
  tableName: z.enum(Object.keys(TARGETS) as [TargetName, ...TargetName[]]),
  studentId: z.string().uuid(),
});

export const changeRequestParamsSchema = z.object({ id: z.string().uuid() });

export const decideChangeRequestSchema = z.discriminatedUnion('decision', [
  z
    .object({
      decision: z.literal('apply'),
      // The version the director saw: the row must not have changed since.
      currentVersion: z.number().int().positive(),
      note: z.string().trim().max(1000).optional(),
    })
    .strict(),
  z
    .object({ decision: z.literal('reject'), note: z.string().trim().max(1000).optional() })
    .strict(),
]);

export type CreateChangeRequestInput = z.infer<typeof createChangeRequestSchema>;
export type DecideChangeRequestInput = z.infer<typeof decideChangeRequestSchema>;
