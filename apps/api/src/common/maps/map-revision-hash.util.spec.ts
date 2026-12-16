import { mapRevisionDigest } from './map-revision-hash.util';

describe('mapRevisionDigest', () => {
  it('is stable for the same input', () => {
    const a = mapRevisionDigest(['b:1', 'a:2']);
    const b = mapRevisionDigest(['b:1', 'a:2']);
    expect(a).toBe(b);
    expect(a).toHaveLength(16);
  });

  it('changes when a part changes', () => {
    const a = mapRevisionDigest(['id:SW1A:n1']);
    const b = mapRevisionDigest(['id:SW1A:n2']);
    expect(a).not.toBe(b);
  });
});