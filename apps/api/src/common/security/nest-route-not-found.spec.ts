import { NotFoundException } from '@nestjs/common';
import { isNestUnmatchedRouteNotFound } from './nest-route-not-found';

describe('isNestUnmatchedRouteNotFound', () => {
  it('matches Nest handler-missing messages', () => {
    expect(isNestUnmatchedRouteNotFound(new NotFoundException('Cannot GET /api/v1/nope'))).toBe(true);
  });

  it('ignores resource-not-found messages', () => {
    expect(isNestUnmatchedRouteNotFound(new NotFoundException('Church not found'))).toBe(false);
    expect(isNestUnmatchedRouteNotFound(new NotFoundException())).toBe(false);
  });
});