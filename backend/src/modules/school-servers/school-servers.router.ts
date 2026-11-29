import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { authenticateServer } from '@/middleware/authenticate-server';
import { authorize } from '@/middleware/authorize';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { resolveSubSchoolId } from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { validate } from '@/shared/utils/validate';
import { SchoolServersService } from './school-servers.service';
import { exportCampusSnapshot } from './campus-snapshot';

const service = new SchoolServersService();
const router = Router();

/** Setting up a campus's server is the school's administration's call. */
const MANAGERS = ['admin', 'super_admin'] as const;

const subSchoolQuery = z.object({ subSchoolId: z.string().uuid().optional() });

const activateBody = z
  .object({
    code: z.string().min(1).max(40),
    machineName: z.string().min(1).max(120).optional(),
    version: z.string().min(1).max(40).optional(),
  })
  .strict();

router.get(
  '/',
  authenticate,
  authorize(...MANAGERS),
  validate({ query: subSchoolQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.status(await resolveSubSchoolId(req)));
  }),
);

router.post(
  '/activation-codes',
  authenticate,
  authorize(...MANAGERS),
  validate({ query: subSchoolQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await service.generateCode(subSchoolId, req.user!.id), 201);
  }),
);

router.post(
  '/revoke',
  authenticate,
  authorize(...MANAGERS),
  validate({ query: subSchoolQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    await service.revoke(await resolveSubSchoolId(req), req.user!.id);
    res.status(204).end();
  }),
);

// Called by the school's PC, which has no account yet: the code is the
// permission. It is not rate-limited by IP: behind the cloud's proxy every
// request shares one address, so a limit would let anyone block every
// school's activation. The code's strength protects it instead: about 49 bits,
// single-use, 7 days, so even 1,000 tries a second for a week have about one
// chance in a million of hitting a pending code.
router.post(
  '/activate',
  validate({ body: activateBody }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.activate(req.body as z.infer<typeof activateBody>), 201);
  }),
);

/**
 * The campus's data, for a server's first start (ADR-013 D4). It carries the
 * accounts' password hashes, so it is only ever given to the campus's own
 * authenticated server, and each export is recorded.
 */
router.get(
  '/snapshot',
  authenticateServer,
  asyncHandler(async (req: Request, res: Response) => {
    // Never cached on the way: it holds password hashes.
    res.set('Cache-Control', 'no-store');
    respond(res, await exportCampusSnapshot(req.schoolServer!));
  }),
);

/** Lets a server check its token, and tells the cloud it is alive. */
router.get(
  '/me',
  authenticateServer,
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, req.schoolServer);
  }),
);

export { router as schoolServersRouter };
