import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.module';
import { MigrationHealthService } from '../../prisma/migration-health.service';
import { Public, Roles } from '../auth/decorators';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly migrations: MigrationHealthService,
  ) {}

  @Public()
  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    const isProd = (process.env.NODE_ENV ?? '').toLowerCase() === 'production';
    return {
      status: 'ok',
      service: 'church-hub-api',
      ...(isProd
        ? {}
        : { build: process.env.GIT_COMMIT ?? process.env.BUILD_SHA ?? 'unknown' }),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('migrations')
  @Roles('PLATFORM_ADMIN')
  async migrationStatus() {
    const report = await this.migrations.check();
    return {
      status: report.ok ? 'ok' : 'degraded',
      ...report,
      timestamp: new Date().toISOString(),
    };
  }
}
