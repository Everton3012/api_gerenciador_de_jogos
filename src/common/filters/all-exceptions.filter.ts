import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import type { RequestWithId } from '../middleware/request-id.middleware';

interface PostgresDriverError {
  code?: string;
  detail?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as Record<string, unknown>;
        if (typeof body.message === 'string' || Array.isArray(body.message)) {
          message = body.message as string | string[];
        }
        error = typeof body.error === 'string' ? body.error : exception.name;
      }
    } else if (exception instanceof QueryFailedError) {
      const driverError = exception.driverError as
        PostgresDriverError | undefined;
      const mapped = this.mapPostgresError(driverError?.code);
      status = mapped.status;
      message = mapped.message;
      error = mapped.error;

      this.logger.warn(
        `Database query error (${driverError?.code ?? 'unknown'}) on ${request.method} ${request.url}`,
      );
    } else {
      const err =
        exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}: ${err.message}`,
        process.env.NODE_ENV === 'production' ? undefined : err.stack,
      );
    }

    response.status(status).json({
      statusCode: status,
      error,
      message,
      path: request.url,
      requestId: request.requestId,
      timestamp: new Date().toISOString(),
    });
  }

  private mapPostgresError(code?: string): {
    status: number;
    error: string;
    message: string;
  } {
    switch (code) {
      case '23505':
        return {
          status: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: 'A record with the provided unique value already exists',
        };
      case '22P02':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          message: 'Invalid identifier or value syntax',
        };
      case '23503':
        return {
          status: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          message: 'Referenced record does not exist',
        };
      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          error: 'Internal Server Error',
          message: 'Internal server error',
        };
    }
  }
}
