import { Router } from 'express';
import PurchaseController from './purchase.controller';
import { purchaseValidations } from '../../utils/validations/purchase.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/purchase', purchaseValidations, validateRequest, PurchaseController.handlePurchaseTicket);

export default router;
