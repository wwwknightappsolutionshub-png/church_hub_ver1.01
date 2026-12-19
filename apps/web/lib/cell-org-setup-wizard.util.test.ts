import { describe, expect, it } from 'vitest';
import { DEFAULT_CELL_ORG_LADDER } from '@church-hub/shared-types';
import { activeWizardStepIndices } from '@/lib/cell-org-setup-wizard.util';

describe('cell-org-setup-wizard.util', () => {
  it('skips district/zone/cells steps when levels disabled', () => {
    const draft = {
      version: 2 as const,
      ladder: {
        levels: DEFAULT_CELL_ORG_LADDER.levels.map((l) =>
          l.key === 'province'
            ? { ...l, enabled: true }
            : l.key === 'district' || l.key === 'zone'
              ? { ...l, enabled: false }
              : l,
        ),
      },
      nodes: [],
    };
    const ids = activeWizardStepIndices(draft).map((i) => i);
    expect(ids).toEqual([0, 1, 4, 6]);
  });

  it('skips provinces step when province level disabled', () => {
    const draft = {
      version: 2 as const,
      ladder: DEFAULT_CELL_ORG_LADDER,
      nodes: [],
    };
    expect(activeWizardStepIndices(draft)).toEqual([0, 6]);
  });
});