import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: any = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exResponse = exception.getResponse();
      if (typeof exResponse === 'string') {
        message = exResponse;
      } else if (typeof exResponse === 'object') {
        const obj = exResponse as any;
        message = obj.message || exception.message;
        errors = obj.errors;
        // Handle validation errors from class-validator
        if (Array.isArray(obj.message)) {
          message = 'Validation failed';
          errors = obj.message;
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      if (/RESOURCE_EXHAUSTED|Quota exceeded/i.test(message)) {
        status = HttpStatus.SERVICE_UNAVAILABLE;
        message =
          'Firebase daily quota was temporarily exceeded. Please retry shortly; usage has been throttled to prevent recurrence.';
        this.logger.warn(`Firestore quota exceeded: ${exception.message}`);
      } else {
        this.logger.error(
          `Unhandled error: ${exception.message}`,
          exception.stack,
        );
      }
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      errors,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}

