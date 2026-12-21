import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { enterTenantContext } from '../../prisma/tenant-context';

/**
 * Binds JWT churchId into AsyncLocalStorage for the Prisma tenant extension
 * and optional Postgres RLS GUCs on subsequent queries in this request.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{
      user?: { churchId?: string | null };
    }>();
    const churchId = req.user?.churchId ?? null;

    // Soft-deleted rows are only visible inside explicit admin restore paths
    // (runWithTenantContextAsync({ includeDeleted: true })), never via query string.
    enterTenantContext({
      churchId,
    });

    return next.handle();
  }
}
