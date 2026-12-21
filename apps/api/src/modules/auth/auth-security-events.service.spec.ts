import { createHash } from 'crypto';
import { AuthSecurityEventsService } from './auth-security-events.service';

describe('AuthSecurityEventsService', () => {
  const audit = { append: jest.fn().mockResolvedValue(undefined) };
  const email = { send: jest.fn().mockResolvedValue({ success: true, messageId: 'm1' }) };
  const config = { get: jest.fn() };
  const prisma = {
    church: { findFirst: jest.fn().mockResolvedValue({ name: 'Demo Church', timezone: 'UTC' }) },
    user: {
      findMany: jest.fn().mockResolvedValue([{ email: 'admin@demo.church' }]),
    },
  };
  const cacheStore = new Map<string, unknown>();
  const cache = {
    get: jest.fn(async (key: string) => cacheStore.get(key)),
    set: jest.fn(async (key: string, val: unknown) => {
      cacheStore.set(key, val);
    }),
    increment: jest.fn(async (key: string) => {
      const prev = Number(cacheStore.get(key) ?? 0);
      const next = prev + 1;
      cacheStore.set(key, next);
      return next;
    }),
  };

  let svc: AuthSecurityEventsService;

  beforeEach(() => {
    cacheStore.clear();
    jest.clearAllMocks();
    cache.get.mockImplementation(async (key: string) => cacheStore.get(key));
    cache.set.mockImplementation(async (key: string, val: unknown) => {
      cacheStore.set(key, val);
    });
    cache.increment.mockImplementation(async (key: string) => {
      const prev = Number(cacheStore.get(key) ?? 0);
      const next = prev + 1;
      cacheStore.set(key, next);
      return next;
    });
    svc = new AuthSecurityEventsService(
      audit as never,
      prisma as never,
      email as never,
      config as never,
      cache as never,
    );
  });

  it('records USER_LOGIN without emailing admins on routine sign-in', async () => {
    const ipHash = createHash('sha256').update('1.2.3.4').digest('hex').slice(0, 12);
    cacheStore.set('auth:login-ip-any:u1', true);
    cacheStore.set(`auth:login-ip:u1:${ipHash}`, true);

    svc.recordLoginSuccess({
      userId: 'u1',
      churchId: 'c1',
      email: 'member@demo.church',
      ip: '1.2.3.4',
    });

    await new Promise((r) => setTimeout(r, 20));
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_LOGIN', actorId: 'u1' }),
    );
    expect(email.send).not.toHaveBeenCalled();
  });

  it('does not email on USER_LOGOUT', async () => {
    svc.recordLogout({ userId: 'u1', churchId: 'c1', ip: '1.2.3.4' });
    await new Promise((r) => setTimeout(r, 20));
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_LOGOUT' }),
    );
    expect(email.send).not.toHaveBeenCalled();
  });

  it('emails after failed sign-in burst threshold', async () => {
    const record = (
      svc as unknown as {
        record: (
          action: string,
          actorId: string | null,
          churchId: string | null,
          ip: string | null,
          metadata: Record<string, string>,
        ) => Promise<void>;
      }
    ).record.bind(svc);
    const fp = 'deadbeefdeadbeef';
    for (let i = 0; i < 5; i++) {
      await record('USER_LOGIN_FAILED', null, null, '9.9.9.9', { emailFingerprint: fp });
    }
    expect(email.send).toHaveBeenCalled();
  });

  it('emails when established user signs in from a new IP', async () => {
    const record = (
      svc as unknown as {
        record: (
          action: string,
          actorId: string | null,
          churchId: string | null,
          ip: string | null,
          metadata: Record<string, string>,
        ) => Promise<void>;
      }
    ).record.bind(svc);
    cacheStore.set('auth:login-ip-any:u1', true);
    await record('USER_LOGIN', 'u1', 'c1', '203.0.113.9', {
      emailFingerprint: 'abc',
      method: 'password',
    });
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ subject: expect.stringContaining('new location') }),
    );
  });

  it('emails on password change', async () => {
    svc.recordPasswordChanged({ userId: 'u1', churchId: 'c1', ip: '1.2.3.4' });
    await new Promise((r) => setTimeout(r, 30));
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'auth', html: expect.any(String) }),
    );
  });
});