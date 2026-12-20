import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { uploadsStaticGuard } from './common/security/uploads-static.guard';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';

function rejectOversizedContactBody(url: string, buf: Buffer) {
  if (url.includes('/marketing/inbound') && buf.length > 24_000) {
    const err = new Error('payload too large') as Error & { status?: number; type?: string };
    err.status = 413;
    err.type = 'entity.too.large';
    throw err;
  }
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  if (isProdEnv()) {
    const debug = (process.env.DEBUG ?? '').trim().toLowerCase();
    if (debug && debug !== '0' && debug !== 'false' && debug !== 'off') {
      throw new Error('DEBUG must be disabled when NODE_ENV=production');
    }
    process.env.DEBUG = '';
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.disable('x-powered-by');

  app.use((req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
    const raw = req.originalUrl ?? req.url ?? '';
    let pathOnly = raw.split('?')[0] ?? '';
    try {
      pathOnly = decodeURIComponent(pathOnly);
    } catch {
      res.status(400).end();
      return;
    }
    const lower = pathOnly.toLowerCase();
    if (
      lower.includes('/.') ||
      lower.includes('%2e') ||
      /^\/\.env/i.test(lower) ||
      lower.includes('/.git')
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  app.use(
    '/api/v1/uploads',
    (
      _req: import('express').Request,
      res: import('express').Response,
      next: import('express').NextFunction,
    ) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      next();
    },
  );

  app.useBodyParser('json', {
    limit: '12mb',
    verify: (req: import('express').Request, _res: import('express').Response, buf: Buffer) => {
      const url = req.originalUrl ?? '';
      rejectOversizedContactBody(url, buf);
      if (url.includes('/wisdom365/webhooks/stripe')) {
        (req as import('express').Request & { rawBody?: Buffer }).rawBody = buf;
      }
    },
  });
  app.useBodyParser('urlencoded', {
    limit: '12mb',
    extended: true,
    verify: (req: import('express').Request, _res: import('express').Response, buf: Buffer) => {
      rejectOversizedContactBody(req.originalUrl ?? '', buf);
    },
  });

  // Trust reverse-proxy hops so req.ip is the real client (never parse raw XFF in app code).
  // TRUST_PROXY: number of hops (default 1 in production), or "false" to disable.
  const trustProxyRaw = (process.env.TRUST_PROXY ?? (isProdEnv() ? '1' : 'false')).toLowerCase();
  if (trustProxyRaw !== 'false' && trustProxyRaw !== '0' && trustProxyRaw !== 'off') {
    const hops = parseInt(trustProxyRaw, 10);
    app.set('trust proxy', Number.isFinite(hops) && hops > 0 ? hops : 1);
  }

  app.use(
    helmet({
      hidePoweredBy: true,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use('/api/v1/uploads', uploadsStaticGuard);
  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/api/v1/uploads/',
  });
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') ?? [
      'http://localhost:3001',
      'http://localhost:3000',
      'http://localhost:8081',
    ],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.setGlobalPrefix('api/v1');

  const isProd = isProdEnv();
  const swaggerEnabled = !isProd;

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Church_Hub API')
      .setDescription('Church community management platform API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.API_PORT ?? 4000;
  await app.listen(port);
  logger.log(`Church_Hub API running on http://localhost:${port}`);
  if (swaggerEnabled) {
    logger.log(`Swagger docs at http://localhost:${port}/api/docs`);
  } else {
    logger.log('Swagger docs disabled in production');
  }
}

function isProdEnv() {
  return (process.env.NODE_ENV ?? '').toLowerCase() === 'production';
}

bootstrap();
