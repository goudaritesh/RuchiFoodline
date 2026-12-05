import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import type { Request, Response } from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppModule } from './app.module';

if (!process.env.VERCEL && !process.env.DATABASE_URL) {
  const candidates = [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../../.env')];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
        const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
      }
      break;
    }
  }
}

export function configureNestApp(app: INestApplication, instanceId: string) {
  app.use(compression());
  app.use((_req: any, res: any, next: any) => {
    res.setHeader('X-Instance-Id', instanceId);
    next();
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const explicitOrigins = (
    process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (explicitOrigins.includes(origin)) return cb(null, true);
      if (/^https:\/\/ruchi-[a-z0-9-]+\.vercel\.app$/i.test(origin)) return cb(null, true);
      if (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):(3000|3001|3002)$/.test(origin)) {
        return cb(null, true);
      }
      return cb(new Error('CORS origin not allowed'), false);
    },
    credentials: true,
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Ruchi Foodline – AI Commerce & Intelligence API')
    .setDescription(
      'Portfolio REST API for Customer E-Commerce, Admin BI, FEFO Inventory Management, B2B Distributors, and AI/ML Analytics.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}

let cachedServerPromise: Promise<(req: Request, res: Response) => void> | null = null;

export async function getServerlessExpressApp() {
  if (!cachedServerPromise) {
    cachedServerPromise = (async () => {
      const instanceId = process.env.INSTANCE_ID || `vercel-${process.pid}`;
      // Use @nestjs/platform-express's bundled Express 4 runtime rather than root Express 5.
      const app = await NestFactory.create(AppModule);
      configureNestApp(app, instanceId);
      await app.init();
      return app.getHttpAdapter().getInstance() as (req: Request, res: Response) => void;
    })();
  }
  return cachedServerPromise;
}

export default async function handler(req: Request, res: Response) {
  const server = await getServerlessExpressApp();
  return server(req, res);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const instanceId = process.env.INSTANCE_ID || `${os.hostname()}-${process.pid}`;
  configureNestApp(app, instanceId);

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  console.log(`NestJS API [${instanceId}] running at http://localhost:${port}/api (Swagger: /api/docs)`);
}

if (!process.env.VERCEL && require.main === module) {
  bootstrap();
}
