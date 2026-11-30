import { Router } from 'express';
import PurchaseStatusController from './purchase-status.controller';
import { purchaseStatusValidations } from '../../utils/validations/purchase-status.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/purchase-status', purchaseStatusValidations, validateRequest, PurchaseStatusController.handleGetPurchaseStatus);

export default router;
