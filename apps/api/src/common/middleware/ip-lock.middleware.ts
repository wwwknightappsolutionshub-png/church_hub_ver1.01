import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { AuthAccessLimitService } from '../../modules/auth/auth-access-limit.service';
import { clientIpFromRequest } from '../../modules/auth/auth-client-ip.util';

@Injectable()
export class IpLockMiddleware implements NestMiddleware {
  constructor(private readonly limits: AuthAccessLimitService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    try {
      await this.limits.assertGlobalIpAllowed(clientIpFromRequest(req));
      next();
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'getStatus' in err && typeof err.getStatus === 'function'
          ? err.getStatus()
          : 429;
      const response =
        err && typeof err === 'object' && 'getResponse' in err && typeof err.getResponse === 'function'
          ? err.getResponse()
          : { message: 'Too many requests' };
      res.status(status).json(response);
    }
  }
}