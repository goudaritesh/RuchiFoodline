import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppModule } from './app.module';

if (!process.env.DATABASE_URL) {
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

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const instanceId = process.env.INSTANCE_ID || `${os.hostname()}-${process.pid}`;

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

  const corsOrigins = Array.from(
    new Set([
      ...(process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...(process.env.NODE_ENV !== 'production'
        ? [
            'http://localhost:3000',
            'http://localhost:3001',
            'http://localhost:3002',
            'http://127.0.0.1:3000',
            'http://127.0.0.1:3001',
            'http://127.0.0.1:3002',
          ]
        : []),
    ]),
  );

  app.enableCors({
    origin: corsOrigins,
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

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  console.log(`NestJS API [${instanceId}] running at http://localhost:${port}/api (Swagger: /api/docs)`);
}

bootstrap();
