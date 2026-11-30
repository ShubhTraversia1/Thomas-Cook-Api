import { Router } from 'express';
import PostBookingSSRBookController from './post-booking-ssr-book.controller';
import { postBookingSSRBookValidations } from '../../utils/validations/post-booking-ssr-book.validations';
import { validateRequest } from '../../middleware/validateRequest';

const router = Router();

router.post('/post-booking-ssr/book', postBookingSSRBookValidations, validateRequest, PostBookingSSRBookController.handleBookPostBookingSSR);

export default router;
