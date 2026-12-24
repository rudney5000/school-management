import { z } from 'zod';

/**
 * A title and a text, each cut of its blank edges. The classes are those the notice is for; none
 * means the whole school.
 */
export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(5000),
  classIds: z.array(z.string().uuid()).max(100).default([]),
});

export const announcementParamsSchema = z.object({
  id: z.string().uuid('Invalid announcement ID'),
});

export type CreateAnnouncementDto = z.infer<typeof createAnnouncementSchema>;
