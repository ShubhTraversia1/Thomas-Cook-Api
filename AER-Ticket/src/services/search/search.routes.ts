import { Router } from 'express';
import SearchController from './search.controller';
import { searchValidations } from '../../utils/validations/search.validations';
import { validateRequest } from '../../middleware/validateRequest';
import { requestTimingMiddleware } from '../../middleware/requestTiming.middleware';

const router = Router();

router.post('/search', requestTimingMiddleware, searchValidations, validateRequest, SearchController.handleSearch);

export default router;
