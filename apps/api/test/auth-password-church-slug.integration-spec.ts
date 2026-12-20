/**
 * Password reset + login with churchSlug; magic-link workspace selection.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from './supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { shouldSkipE2e } from './e2e-env';

const describeE2e = shouldSkipE2e() ? describe.skip : describe;
const NEW_PASSWORD = 'ChurchHub123!Aa';

describeE2e('Auth password church slug (multi-tenant email)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let auth: AuthService;
  const ts = Date.now();
  const sharedEmail = `shared-login-${ts}@church-slug.test`;
  let slugA: string;
  let slugB: string;
  let churchAId: string;
  let churchBId: string;
  let userAId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
    auth = app.get(AuthService);

    slugA = `slug-a-${ts}`;
    slugB = `slug-b-${ts}`;
    const hash = await bcrypt.hash('Temporary9!Pass', 12);
    const churchA = await prisma.church.create({
      data: { name: 'Church A Slug Test', slug: slugA },
    });
    const churchB = await prisma.church.create({
      data: { name: 'Church B Slug Test', slug: slugB },
    });
    churchAId = churchA.id;
    churchBId = churchB.id;

    const userA = await prisma.user.create({
      data: {
        churchId: churchAId,
        email: sharedEmail,
        passwordHash: hash,
        firstName: 'Shared',
        lastName: 'A',
      },
    });
    userAId = userA.id;
    await prisma.user.create({
      data: {
        churchId: churchBId,
        email: sharedEmail,
        passwordHash: hash,
        firstName: 'Shared',
        lastName: 'B',
      },
    });
  }, 120_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.authLinkToken.deleteMany({ where: { userId: userAId } });
      await prisma.user.deleteMany({ where: { email: sharedEmail } });
      await prisma.church.deleteMany({ where: { id: { in: [churchAId, churchBId] } } });
    }
    await app?.close();
  });

  it('reset password returns churchSlug; login works with correct slug only', async () => {
    const setupUrl = await auth.createPasswordSetupLink(userAId);
    const token = new URL(setupUrl).searchParams.get('token');
    expect(token).toBeTruthy();

    const resetRes = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: NEW_PASSWORD });
    expect([200, 201]).toContain(resetRes.status);
    expect(resetRes.body.churchSlug).toBe(slugA);
    expect(resetRes.body.email).toBe(sharedEmail);

    const wrongSlug = await request(app.getHttpServer())
      .post('/api/v1/auth/shortpush')
      .send({ email: sharedEmail, password: NEW_PASSWORD, churchSlug: slugB });
    expect(wrongSlug.status).toBe(401);

    const ok = await request(app.getHttpServer())
      .post('/api/v1/auth/shortpush')
      .send({ email: sharedEmail, password: NEW_PASSWORD, churchSlug: slugA });
    expect([200, 201]).toContain(ok.status);
    expect(ok.body.accessToken).toBeTruthy();
  });

  it('magic-link requires workspace when email exists in multiple churches', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/magic-link')
      .send({ email: sharedEmail });
    expect(res.status).toBe(409);
    const code =
      res.body.code ??
      (typeof res.body.message === 'object' ? res.body.message?.code : undefined);
    expect(code).toBe('LOGIN_WORKSPACE_REQUIRED');
  });

  it('magic-link succeeds with churchSlug', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/magic-link')
      .send({ email: sharedEmail, churchSlug: slugA });
    expect([200, 201]).toContain(res.status);
    expect(res.body.message).toMatch(/sent a link/i);
  });
});