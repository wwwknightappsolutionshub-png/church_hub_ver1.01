import { ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { TenantContextInterceptor } from './tenant-context.interceptor';
import { getTenantContext } from '../../prisma/tenant-context';

describe('TenantContextInterceptor security', () => {
  const interceptor = new TenantContextInterceptor();

  it('ignores includeDeleted query param (no soft-delete bypass via URL)', (done) => {
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { churchId: 'church-a' },
          query: { includeDeleted: 'true' },
        }),
      }),
    } as unknown as ExecutionContext;

    interceptor.intercept(ctx, { handle: () => of('ok') }).subscribe({
      next: () => {
        expect(getTenantContext().churchId).toBe('church-a');
        expect(getTenantContext().includeDeleted).toBeUndefined();
        done();
      },
    });
  });
});