import { Request, Response, NextFunction } from 'express';
import { validationResult } from 'express-validator';
import { ErrorCode } from '../utils/error.util';
import logger from '../utils/logger';

export function validateRequest(req: Request, res: Response, next: NextFunction): any {
    let errors: any = validationResult(req);
    errors = errors.array().map((error: any) => ({
        uid: "",
        errorCode: ErrorCode.VALIDATION_FAILED,
        errorMessage: error.msg,
    }));


    if (errors.length >= 1) {
        // Put the actual reasons in message: API-Gateway surfaces only the vendor's message to the caller
        const reasonText = Array.from(new Set(errors.map((error: any) => error.errorMessage))).join('; ');
        logger.error('Validation Errors');
        logger.error(errors);
        return res.status(400).json({
            success: false,
            status: 400,
            message: `Validation error: ${reasonText}`,
            errorInfo: errors,
        });
    }
    next();
};
