import { Router } from 'express';
import CancelTicketController from './cancel-ticket.controller';
import { cancelTicketValidations } from '../../utils/validations/cancel-ticket.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/cancel-ticket', cancelTicketValidations, validateRequest, CancelTicketController.handleCancelTicket);

export default router;
