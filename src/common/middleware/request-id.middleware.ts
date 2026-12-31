import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { sanitizeLogUrl } from '../utils/string.util';

export interface RequestWithId extends Request {
  requestId?: string;
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: RequestWithId, res: Response, next: NextFunction): void {
    const incomingId = req.header('x-request-id')?.trim();
    const requestId =
      incomingId && incomingId.length <= 128 ? incomingId : randomUUID();

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startedAt = Date.now();
    res.on('finish', () => {
      if (process.env.NODE_ENV === 'test') {
        return;
      }
      const durationMs = Date.now() - startedAt;
      const safePath = sanitizeLogUrl(req.originalUrl || req.url);
      this.logger.log(
        `[${requestId}] ${req.method} ${safePath} ${res.statusCode} ${durationMs}ms`,
      );
    });

    next();
  }
}
