import { Router } from 'express';
import CreateBookingController from './create-booking.controller';
import { createBookingValidations } from '../../utils/validations/create-booking.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/create-booking', createBookingValidations, validateRequest, CreateBookingController.handleCreateBooking);

export default router;
