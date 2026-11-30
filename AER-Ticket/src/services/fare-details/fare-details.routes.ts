import { Router } from 'express';
import FareDetailsController from './fare-details.controller';
import { fareDetailsValidations } from '../../utils/validations/fare-details.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/fare-details', fareDetailsValidations, validateRequest, FareDetailsController.handleGetFareDetails);

export default router;
