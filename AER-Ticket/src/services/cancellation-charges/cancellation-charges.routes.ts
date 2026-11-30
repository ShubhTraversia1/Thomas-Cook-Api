import { Router } from 'express';
import CancellationChargesController from './cancellation-charges.controller';
import { cancellationChargesValidations } from '../../utils/validations/cancellation-charges.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/cancellation-charges', cancellationChargesValidations, validateRequest, CancellationChargesController.handleGetCancellationCharges);

export default router;
