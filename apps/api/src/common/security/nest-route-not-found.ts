import { NotFoundException } from '@nestjs/common';

/** True only for Nest's "no handler matched" 404 — not tenant/resource missing. */
export function isNestUnmatchedRouteNotFound(exception: NotFoundException): boolean {
  const msg = typeof exception.message === 'string' ? exception.message : '';
  return /^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /.test(msg);
}