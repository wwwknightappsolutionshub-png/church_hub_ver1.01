/**
 * Cross-tenant IDOR: Church A token cannot read Church B membership or business records by UUID.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'crypto';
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
  if (!user) throw new Error(`Seed user missing: ${email}`);
  const session = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      expiresAt: new Date(Date.now() + 60 * 60_000),
    },
  });
  return jwt.signAsync(
    { sub: user.id, churchId: user.churchId, email: user.email, sid: session.id },
    { secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '15m' },
  );
}

describeE2e('Membership + business cross-tenant IDOR', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let memberToken: string;
  let churchBId: string | null = null;
  let memberBId: string | null = null;
  let profileBId: string | null = null;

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
    memberToken = await mintAccessToken(app, 'member@demo.church');

    const churchB = await prisma.church.create({
      data: { name: 'IDOR Church B', slug: `idor-b-${Date.now()}` },
    });
    churchBId = churchB.id;
    const memberB = await prisma.member.create({
      data: {
        churchId: churchB.id,
        firstName: 'Foreign',
        lastName: 'Member',
        email: `foreign-${Date.now()}@example.com`,
        status: 'ACTIVE_MEMBER',
      },
    });
    memberBId = memberB.id;
    const profileB = await prisma.businessProfile.create({
      data: {
        churchId: churchB.id,
        memberId: memberB.id,
        businessName: 'Foreign Biz',
      },
    });
    profileBId = profileB.id;
  }, 120_000);

  afterAll(async () => {
    if (profileBId) {
      await prisma.businessProfile.delete({ where: { id: profileBId } }).catch(() => undefined);
    }
    if (memberBId) {
      await prisma.member.delete({ where: { id: memberBId } }).catch(() => undefined);
    }
    if (churchBId) {
      await prisma.church.delete({ where: { id: churchBId } }).catch(() => undefined);
    }
    await app?.close();
  });

  it('denies Church A admin from loading Church B member by id', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/membership/members/${memberBId}`)
      .set(auth(adminToken));
    expect(res.status).toBe(404);
  });

  it('denies Church A admin from loading Church B business profile by id', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/business/profiles/${profileBId}`)
      .set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body).toBeFalsy();
  });

  it('denies standard member from membership stats (RBAC)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/membership/stats')
      .set(auth(memberToken));
    expect(res.status).toBe(403);
  });
});