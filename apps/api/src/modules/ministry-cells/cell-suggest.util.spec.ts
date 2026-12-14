import { rankCellBranchSuggestions } from './cell-suggest.util';

describe('rankCellBranchSuggestions', () => {
  const branches = [
    {
      id: 'b1',
      name: 'North Cell',
      postcode: 'N1 1AA',
      location: 'Islington',
      provinceId: 'p1',
      provinceName: 'North',
    },
    {
      id: 'b2',
      name: 'South Cell',
      postcode: 'SE1 1AA',
      location: 'Southwark',
      provinceId: 'p2',
      provinceName: 'South',
    },
  ];

  it('prefers exact branch postcode', () => {
    const out = rankCellBranchSuggestions({
      memberPostcode: 'N1 1AA',
      branches,
      provinces: [{ id: 'p1', postcodes: ['N1'] }],
      coordsByPostcodeKey: new Map(),
    });
    expect(out[0]?.branchId).toBe('b1');
    expect(out[0]?.reason).toBe('exact_branch_postcode');
  });

  it('uses province coverage when no exact match', () => {
    const out = rankCellBranchSuggestions({
      memberPostcode: 'N1 2BB',
      branches,
      provinces: [{ id: 'p1', postcodes: ['N1'] }],
      coordsByPostcodeKey: new Map(),
    });
    expect(out.some((s) => s.branchId === 'b1' && s.reason === 'province_coverage')).toBe(true);
  });
});