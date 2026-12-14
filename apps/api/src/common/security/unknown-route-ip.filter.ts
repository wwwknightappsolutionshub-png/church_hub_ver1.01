import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  NotFoundException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthAccessLimitService } from '../../modules/auth/auth-access-limit.service';
import { clientIpFromRequest } from '../../modules/auth/auth-client-ip.util';
import { isNestUnmatchedRouteNotFound } from './nest-route-not-found';

/** Counts probing 404s — after threshold, IP is blocked globally for 12h. */
@Catch(NotFoundException)
export class UnknownRouteIpFilter implements ExceptionFilter {
  constructor(private readonly limits: AuthAccessLimitService) {}

  async catch(exception: NotFoundException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest();
    const res = ctx.getResponse<Response>();
    const ip = clientIpFromRequest(req);
    if (isNestUnmatchedRouteNotFound(exception)) {
      await this.limits.recordUnknownRouteHit(ip);
    }

    const isProd = (process.env.NODE_ENV ?? '').toLowerCase() === 'production';
    res.status(HttpStatus.NOT_FOUND).json({
      statusCode: HttpStatus.NOT_FOUND,
      message: isProd ? 'Not Found' : exception.message,
      error: 'Not Found',
    });
  }
}