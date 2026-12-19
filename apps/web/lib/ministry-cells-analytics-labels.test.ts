import { describe, expect, it } from 'vitest';
import { formatAnalyticsTotalLabel } from '@/lib/ministry-cells-analytics-labels';

describe('formatAnalyticsTotalLabel', () => {
  it('maps API branch totals key to Cells', () => {
    expect(formatAnalyticsTotalLabel('branches')).toBe('Cells');
  });
});