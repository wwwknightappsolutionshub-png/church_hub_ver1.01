import { hashChopDeviceKey } from './chop-device-key';

describe('hashChopDeviceKey', () => {
  const prior = process.env.CHOP_DEVICE_HASH_SECRET;

  beforeAll(() => {
    process.env.CHOP_DEVICE_HASH_SECRET = 'test-chop-device-pepper-min-32-chars!!';
  });

  afterAll(() => {
    if (prior === undefined) delete process.env.CHOP_DEVICE_HASH_SECRET;
    else process.env.CHOP_DEVICE_HASH_SECRET = prior;
  });

  it('is stable and church-scoped', () => {
    const a = hashChopDeviceKey('church-a', 'device-1abcdefghij');
    const b = hashChopDeviceKey('church-a', 'device-1abcdefghij');
    const c = hashChopDeviceKey('church-b', 'device-1abcdefghij');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});