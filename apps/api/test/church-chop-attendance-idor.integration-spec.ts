/**
 * Cross-tenant IDOR: Church A cannot read or create CHOP attendance as Church B.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from './supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { shouldSkipE2e } from './e2e-env';
import { parseChopMeetingDate } from '../src/common/church-chop-date';

const describeE2e = shouldSkipE2e() ? describe.skip : describe;

async function mintAccessToken(app: INestApplication, email: string): Promise<string> {
  const prisma = app.get(PrismaService);
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' }, isActive: true },
  });
  if (!user) throw new Error(`Seed user missing: ${email}`);
  return jwt.signAsync(
    { sub: user.id, churchId: user.churchId, email: user.email },
    { secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '15m' },
  );
}

describeE2e('CHOP attendance cross-tenant IDOR', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let churchBId: string | null = null;
  let chopRowId: string | null = null;
  let poolRowId: string | null = null;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const day = '2030-06-15';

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
    adminToken = await mintAccessToken(app, 'admin@demo.church');

    const churchB = await prisma.church.create({
      data: { name: 'CHOP IDOR Church B', slug: `chop-idor-b-${Date.now()}` },
    });
    churchBId = churchB.id;
    const pastorRole = await prisma.role.findFirstOrThrow({ where: { name: 'PASTOR' } });
    const pastorB = await prisma.user.create({
      data: {
        churchId: churchB.id,
        email: `chop-pastor-b-${Date.now()}@example.com`,
        passwordHash: 'x',
        firstName: 'B',
        lastName: 'Pastor',
        roles: { create: { roleId: pastorRole.id } },
      },
    });
    const row = await prisma.churchChopAttendance.create({
      data: {
        churchId: churchB.id,
        meetingDate: parseChopMeetingDate(day),
        maleCount: 10,
        femaleCount: 12,
        childrenCount: 3,
        testifiersCount: 1,
        firstTimersCount: 0,
        recordedByUserId: pastorB.id,
      },
    });
    chopRowId = row.id;
    const pool = await prisma.churchChopAttendancePoolSubmission.create({
      data: {
        churchId: churchB.id,
        meetingDate: parseChopMeetingDate(day),
        maleCount: 5,
        femaleCount: 5,
        childrenCount: 1,
        testifiersCount: 0,
        firstTimersCount: 0,
        submittedByUserId: pastorB.id,
        deviceKeyHash: 'test-hash-b-only',
      },
    });
    poolRowId = pool.id;
  }, 120_000);

  afterAll(async () => {
    if (poolRowId) {
      await prisma.churchChopAttendancePoolSubmission
        .delete({ where: { id: poolRowId } })
        .catch(() => undefined);
    }
    if (chopRowId) {
      await prisma.churchChopAttendance.delete({ where: { id: chopRowId } }).catch(() => undefined);
    }
    if (churchBId) {
      await prisma.userRole.deleteMany({ where: { user: { churchId: churchBId } } });
      await prisma.user.deleteMany({ where: { churchId: churchBId } });
      await prisma.church.delete({ where: { id: churchBId } }).catch(() => undefined);
    }
    await app?.close();
  });

  it('denies Church A admin from patching Church B CHOP row', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/membership/chop-attendance/${chopRowId}`)
      .set(auth(adminToken))
      .send({ maleCount: 99 });
    expect(res.status).toBe(404);
  });

  it('denies Church A admin from accepting Church B pool row', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/membership/chop-attendance/pool/${poolRowId}/accept`)
      .set(auth(adminToken))
      .send({ maleCount: 99 });
    expect(res.status).toBe(404);
  });

  it('pool inbox for Church A does not include Church B rows', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/membership/chop-attendance/pool?status=PENDING')
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    const rows = res.body as Array<{ id: string }>;
    expect(rows.some((r) => r.id === poolRowId)).toBe(false);
  });

  it('returns empty list scoped to Church A only (no Church B rows)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/membership/chop-attendance?from=${day}&to=${day}`)
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    const rows = res.body as Array<{ id: string }>;
    expect(rows.some((r) => r.id === chopRowId)).toBe(false);
  });
});