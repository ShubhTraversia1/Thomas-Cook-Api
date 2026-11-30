import { Router } from 'express';
import ReissuePaxInfoController from './reissue-pax-info.controller';
import { reissuePaxInfoValidations } from '../../utils/validations/reissue-pax-info.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/reissue-pax-info', reissuePaxInfoValidations, validateRequest, ReissuePaxInfoController.handleGetReissuePaxInfo);

export default router;
