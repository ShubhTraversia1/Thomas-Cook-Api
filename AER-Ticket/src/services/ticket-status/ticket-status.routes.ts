import { Router } from 'express';
import TicketStatusController from './ticket-status.controller';
import { ticketStatusValidations } from '../../utils/validations/ticket-status.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/ticket-status', ticketStatusValidations, validateRequest, TicketStatusController.handleGetTicketStatus);

export default router;
