import { Router, type Request, type Response } from 'express';
import type { z } from 'zod';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { validate } from '@/shared/utils/validate';
import {
  countryCurrencySchema,
  countryParamsSchema,
  createCurrencySchema,
  currencyListQuerySchema,
  currencyParamsSchema,
  updateCurrencySchema,
} from './currencies.schema';
import { CurrenciesService } from './currencies.service';

const service = new CurrenciesService();
const router = Router();

router.use(authenticate);

/** Anyone signed in reads what can be billed in; the platform also sees what was turned off. */
router.get(
  '/',
  validate({ query: currencyListQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { all } = req.query as z.infer<typeof currencyListQuerySchema>;
    respond(res, await service.list(req.user!.role === 'super_admin' && all === true));
  }),
);

// The catalogue is the platform's: a school picks from it, it does not change it.
router.post(
  '/',
  authorize('super_admin'),
  validate({ body: createCurrencySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(res, await service.create(req.body as z.infer<typeof createCurrencySchema>), 201);
  }),
);

router.get(
  '/countries',
  authorize('super_admin'),
  asyncHandler(async (_req: Request, res: Response) => {
    respond(res, await service.countries());
  }),
);

router.put(
  '/countries/:countryId',
  authorize('super_admin'),
  validate({ params: countryParamsSchema, body: countryCurrencySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { currencyId } = req.body as z.infer<typeof countryCurrencySchema>;
    respond(res, await service.setCountryCurrency(req.params.countryId!, currencyId));
  }),
);

router.patch(
  '/:id',
  authorize('super_admin'),
  validate({ params: currencyParamsSchema, body: updateCurrencySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    respond(
      res,
      await service.update(req.params.id!, req.body as z.infer<typeof updateCurrencySchema>),
    );
  }),
);

router.delete(
  '/:id',
  authorize('super_admin'),
  validate({ params: currencyParamsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    await service.remove(req.params.id!);
    res.status(204).send();
  }),
);

export { router as currenciesRouter };
