/**
 * Cross-tenant IDOR: Church A admin must not delete Church B staff by user id.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import request from './supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { shouldSkipE2e } from './e2e-env';

const describeE2e = shouldSkipE2e() ? describe.skip : describe;

async function mintAccessToken(app: INestApplication, email: string): Promise<string> {
  const prisma = app.get(PrismaService);
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' }, isActive: true },
  });
  if (!user) {
    throw new Error(`Seed user missing for church-staff IDOR test: ${email}`);
  }
  const session = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      expiresAt: new Date(Date.now() + 60 * 60_000),
    },
  });
  return jwt.signAsync(
    { sub: user.id, churchId: user.churchId, email: user.email, sid: session.id },
    {
      secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: '15m',
    },
  );
}

describeE2e('Church Staff DELETE cross-tenant IDOR', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let churchBId: string | null = null;
  let victimUserId: string | null = null;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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

    const memberRole = await prisma.role.findFirstOrThrow({ where: { name: 'MEMBER' } });
    const churchB = await prisma.church.create({
      data: {
        name: 'IDOR Staff Church B',
        slug: `idor-staff-b-${Date.now()}`,
      },
    });
    churchBId = churchB.id;

    const victim = await prisma.user.create({
      data: {
        churchId: churchB.id,
        email: `idor-staff-victim-${Date.now()}@example.com`,
        passwordHash: await bcrypt.hash('ChurchHub123!', 12),
        firstName: 'Other',
        lastName: 'Tenant',
        roles: { create: { roleId: memberRole.id } },
      },
    });
    victimUserId = victim.id;
  }, 120_000);

  afterAll(async () => {
    if (victimUserId) {
      await prisma.userRole.deleteMany({ where: { userId: victimUserId } });
      await prisma.user.delete({ where: { id: victimUserId } }).catch(() => undefined);
    }
    if (churchBId) {
      await prisma.church.delete({ where: { id: churchBId } }).catch(() => undefined);
    }
    await app?.close();
  });

  it('returns 404 when deleting a staff user from another church', async () => {
    expect(victimUserId).toBeTruthy();
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/church-staff/${victimUserId}`)
      .set(auth(adminToken));
    expect(res.status).toBe(404);

    const stillThere = await prisma.user.findUnique({ where: { id: victimUserId! } });
    expect(stillThere).not.toBeNull();
  });
});