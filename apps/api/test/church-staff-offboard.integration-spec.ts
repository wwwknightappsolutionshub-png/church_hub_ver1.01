/**
 * Church Staff offboard: no access, no leadership, member remains congregant-only.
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
    throw new Error(`Seed user missing for offboard tests: ${email}`);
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

describeE2e('Church Staff offboard (congregant-only)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let unitId: string;
  let deactivateStaffId: string;
  let deleteStaffId: string;
  let deactivateEmail: string;
  let deleteEmail: string;
  const password = 'ChurchHub123!';
  const passwordHash = bcrypt.hashSync(password, 12);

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

    const unitsRes = await request(app.getHttpServer())
      .get('/api/v1/service-units')
      .set(auth(adminToken));
    expect(unitsRes.status).toBe(200);
    unitId = (unitsRes.body as Array<{ id: string }>)[0]?.id;
    expect(unitId).toBeTruthy();

    const ts = Date.now();
    deactivateEmail = `offboard-deactivate-${ts}@demo.church`;
    deleteEmail = `offboard-delete-${ts}@demo.church`;

    const createDeactivate = await request(app.getHttpServer())
      .post('/api/v1/church-staff')
      .set(auth(adminToken))
      .send({
        email: deactivateEmail,
        password,
        firstName: 'Off',
        lastName: 'Deactivate',
        roles: ['LEADER'],
        serviceUnitIds: [unitId],
      });
    expect([200, 201]).toContain(createDeactivate.status);
    deactivateStaffId = createDeactivate.body.id as string;

    const createDelete = await request(app.getHttpServer())
      .post('/api/v1/church-staff')
      .set(auth(adminToken))
      .send({
        email: deleteEmail,
        password,
        firstName: 'Off',
        lastName: 'Delete',
        roles: ['LEADER'],
        serviceUnitIds: [unitId],
      });
    expect([200, 201]).toContain(createDelete.status);
    deleteStaffId = createDelete.body.id as string;

    await prisma.user.updateMany({
      where: { id: { in: [deactivateStaffId, deleteStaffId] } },
      data: { passwordHash },
    });
  }, 120_000);

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [deactivateEmail, deleteEmail] } },
    }).catch(() => undefined);
    await app?.close();
  });

  it('deactivate offboards access and leadership but keeps active member', async () => {
    const memberBefore = await prisma.member.findFirst({
      where: { userId: deactivateStaffId },
      include: {
        serviceUnitLeaderships: true,
        serviceUnitMemberships: true,
      },
    });
    expect(memberBefore).toBeTruthy();
    expect(memberBefore!.serviceUnitLeaderships.length).toBeGreaterThan(0);

    const patch = await request(app.getHttpServer())
      .patch(`/api/v1/church-staff/${deactivateStaffId}`)
      .set(auth(adminToken))
      .send({ isActive: false });
    expect(patch.status).toBe(200);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/shortpush')
      .send({ email: deactivateEmail, password });
    expect(login.status).toBe(401);

    const roleCount = await prisma.userRole.count({ where: { userId: deactivateStaffId } });
    expect(roleCount).toBe(0);

    const user = await prisma.user.findFirst({ where: { id: deactivateStaffId } });
    expect(user?.isActive).toBe(false);

    const member = await prisma.member.findFirst({
      where: { id: memberBefore!.id },
    });
    expect(member).toBeTruthy();
    expect(member!.deletedAt).toBeNull();
    expect(member!.userId).toBeNull();
    expect(member!.roles).not.toEqual(expect.arrayContaining(['LEADER', 'ADMIN', 'PASTOR']));

    const leaders = await prisma.serviceUnitLeader.count({
      where: { memberId: member!.id },
    });
    expect(leaders).toBe(0);

    const audit = await prisma.securityAuditLog.findFirst({
      where: {
        churchId: user!.churchId!,
        targetId: deactivateStaffId,
        action: 'STAFF_OFFBOARDED',
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).toBeTruthy();
    expect((audit!.metadata as { reason?: string })?.reason).toBe('staff_deactivated');
  });

  it('hard delete offboards and removes user while member stays congregant-only', async () => {
    const memberBefore = await prisma.member.findFirst({
      where: { userId: deleteStaffId },
    });
    expect(memberBefore).toBeTruthy();

    const del = await request(app.getHttpServer())
      .delete(`/api/v1/church-staff/${deleteStaffId}`)
      .set(auth(adminToken));
    expect(del.status).toBe(200);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/shortpush')
      .send({ email: deleteEmail, password });
    expect(login.status).toBe(401);

    const user = await prisma.user.findFirst({ where: { id: deleteStaffId } });
    expect(user).toBeNull();

    const member = await prisma.member.findFirst({
      where: { id: memberBefore!.id },
    });
    expect(member).toBeTruthy();
    expect(member!.deletedAt).toBeNull();
    expect(member!.userId).toBeNull();
    expect(member!.roles).not.toEqual(expect.arrayContaining(['LEADER', 'ADMIN', 'PASTOR']));

    const leaders = await prisma.serviceUnitLeader.count({
      where: { memberId: member!.id },
    });
    expect(leaders).toBe(0);
  });
});