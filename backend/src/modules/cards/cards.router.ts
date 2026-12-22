import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { CardsController } from './cards.controller';
import { cardParamsSchema, classParamsSchema, issueCardsSchema } from './cards.schema';

const router = Router();
const controller = new CardsController();

// Public: the QR code of a card opens this. The id in it is the secret.
router.get('/verify/:id', validate({ params: cardParamsSchema }), controller.verify);

router.use(authenticate);

/** Who prints the cards, and who may cancel a lost one. */
const printers = authorize('admin', 'director', 'secretary');
const managers = authorize('admin', 'director');

router.get(
  '/classes/:classId',
  printers,
  validate({ params: classParamsSchema }),
  controller.classCards,
);
router.post('/issue', printers, validate({ body: issueCardsSchema }), controller.issue);
router.post('/:id/revoke', managers, validate({ params: cardParamsSchema }), controller.revoke);

export { router as cardsRouter };
