import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis: Redis | null = null;
  private readonly maxEntries = 500;
  private memoryStore = new Map<string, { value: string; expiresAt: number }>();
  private hits = 0;
  private misses = 0;

  constructor() {
    const url = process.env.REDIS_URL;
    if (url && process.env.DISABLE_REDIS !== 'true') {
      try {
        this.redis = new Redis(url, {
          maxRetriesPerRequest: 1,
          lazyConnect: true,
          retryStrategy: () => null,
        });
        this.redis.on('error', () => {
          this.redis = null;
        });
        this.redis.connect().catch(() => {
          this.logger.warn('Redis unavailable; using bounded in-memory LRU cache.');
          this.redis = null;
        });
      } catch {
        this.redis = null;
      }
    }
  }

  getStats() {
    return {
      backend: this.redis ? 'redis' : 'memory-lru',
      entries: this.memoryStore.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      hitRate: this.hits + this.misses > 0 ? Number(((this.hits / (this.hits + this.misses)) * 100).toFixed(1)) : 0,
    };
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          this.hits += 1;
          return JSON.parse(raw) as T;
        }
        this.misses += 1;
        return null;
      } catch {
        // fallback to memory LRU
      }
    }

    const entry = this.memoryStore.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      this.misses += 1;
      return null;
    }
    // Refresh LRU order
    this.memoryStore.delete(key);
    this.memoryStore.set(key, entry);
    this.hits += 1;
    return JSON.parse(entry.value) as T;
  }

  async set(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redis) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch {
        // fallback
      }
    }
    if (this.memoryStore.has(key)) {
      this.memoryStore.delete(key);
    } else if (this.memoryStore.size >= this.maxEntries) {
      const oldestKey = this.memoryStore.keys().next().value;
      if (oldestKey) this.memoryStore.delete(oldestKey);
    }
    this.memoryStore.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async del(key: string): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        // ignore
      }
    }
    this.memoryStore.delete(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of Array.from(this.memoryStore.keys())) {
      if (key.startsWith(prefix)) {
        this.memoryStore.delete(key);
      }
    }
    if (this.redis) {
      try {
        const keys = await this.redis.keys(`${prefix}*`);
        if (keys.length) await this.redis.del(...keys);
      } catch {
        // ignore
      }
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit().catch(() => {});
    }
  }
}

@Global()
@Module({
  providers: [CacheService],
  exports: [CacheService],
})
export class CacheModule {}
