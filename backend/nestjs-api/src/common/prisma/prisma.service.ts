import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Ensures local/embedded PostgreSQL URLs disable conflicting named prepared
 * statements (`pgbouncer=true`) so PGlite multi-socket/watch reloads never
 * throw PostgreSQL 42P05 ("prepared statement already exists").
 */
function normalizeDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.includes('pgbouncer=')) return rawUrl;
  const isLocal = rawUrl.includes('localhost') || rawUrl.includes('127.0.0.1');
  if (!isLocal) return rawUrl;
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}pgbouncer=true`;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const normalized = normalizeDatabaseUrl(process.env.DATABASE_URL);
    super(normalized ? { datasources: { db: { url: normalized } } } : undefined);
  }

  async onModuleInit() {
    if (!process.env.DATABASE_URL) {
      return;
    }
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
