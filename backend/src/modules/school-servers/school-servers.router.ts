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
import { receiveSync, syncCursor, SYNCED_TABLES, type SyncEntry } from './sync-receive';
import { CHANGES_BATCH, confirmChanges, pendingChanges } from './sync-journal';
import { mimeOfKey } from '@/lib/sync/files';
import { readCampusFile, writeCampusFile } from './sync-files';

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

const syncBody = z
  .object({
    entries: z
      .array(
        z
          .object({
            seq: z.number().int().positive(),
            table: z.enum(Object.keys(SYNCED_TABLES) as [string, ...string[]]),
            rowId: z.string().uuid().nullable(),
            op: z.enum(['upsert', 'delete']),
            row: z.record(z.unknown()),
            version: z.number().int().positive(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

/**
 * A batch of a server's changes (ADR-012), applied all or nothing. Its body
 * parser is mounted in app.ts with a larger limit than the default 100 kB.
 */
router.post(
  '/sync',
  authenticateServer,
  validate({ body: syncBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const { entries } = req.body as z.infer<typeof syncBody>;
    respond(res, await receiveSync(req.schoolServer!, entries as SyncEntry[]));
  }),
);

/** Where the server's sending resumes after an outage. */
router.get(
  '/sync/cursor',
  authenticateServer,
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await syncCursor(req.schoolServer!.id));
  }),
);

/**
 * What the cloud has for the server: reference data and change requests
 * (ADR-012 point 2). The server asks; the cloud never calls a school.
 */
router.get(
  '/changes',
  authenticateServer,
  asyncHandler(async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    respond(res, await pendingChanges(req.schoolServer!.id));
  }),
);

const confirmBody = z
  .object({ seqs: z.array(z.number().int().positive()).min(1).max(CHANGES_BATCH) })
  .strict();

/** The server applied these entries: they are not sent again. */
router.post(
  '/changes/ack',
  authenticateServer,
  validate({ body: confirmBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const { seqs } = req.body as z.infer<typeof confirmBody>;
    await confirmChanges(req.schoolServer!.id, seqs);
    respond(res, { confirmed: seqs.length });
  }),
);

const fileQuery = z.object({ key: z.string().min(1).max(300) }).strict();

/**
 * A frozen PDF the server issued, sent before the row that names it (ADR-012
 * point 1). Its body is the PDF; the parser is mounted in app.ts.
 */
router.put(
  '/files',
  authenticateServer,
  validate({ query: fileQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    await writeCampusFile(req.schoolServer!, req.query.key as string, req.body);
    res.status(204).end();
  }),
);

/** A campus's PDF the server does not have, an old one issued before its server. */
router.get(
  '/files',
  authenticateServer,
  validate({ query: fileQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    const bytes = await readCampusFile(req.schoolServer!, req.query.key as string);
    res
      .set('Cache-Control', 'no-store')
      .type(mimeOfKey(req.query.key as string))
      .send(Buffer.from(bytes));
  }),
);

const reportBody = z
  .object({
    pending: z.number().int().min(0),
    oldestAt: z.string().datetime().nullable(),
    byTable: z.record(
      z.enum(Object.keys(SYNCED_TABLES) as [string, ...string[]]),
      z.number().int().min(0),
    ),
  })
  .strict();

/**
 * How many changes the server still has to send (ADR-012). The server says it,
 * the cloud only keeps the last word and when it came.
 */
router.post(
  '/report',
  authenticateServer,
  validate({ body: reportBody }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof reportBody>;
    await service.recordBacklog(req.schoolServer!.id, {
      pending: body.pending,
      oldestAt: body.oldestAt ? new Date(body.oldestAt) : null,
      byTable: body.byTable,
    });
    respond(res, { recorded: true });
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
