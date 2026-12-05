import { Global, Injectable, Module } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';

@Injectable()
export class StorageService {
  private readonly baseDir = process.env.VERCEL
    ? '/tmp/ruchi-uploads'
    : path.resolve(process.cwd(), 'uploads');

  constructor() {
    try {
      fs.mkdirSync(this.baseDir, { recursive: true });
    } catch {
      // Read-only deployment filesystem fallback handled in /tmp on write
    }
  }

  async saveObject(folder: string, fileName: string, buffer: Buffer): Promise<{ provider: string; key: string; url: string }> {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${folder}/${Date.now()}-${safeName}`;
    const targetPath = path.join(this.baseDir, key);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buffer);
    return {
      provider: process.env.STORAGE_PROVIDER || 'local',
      key,
      url: `/api/storage/${key}`,
    };
  }
}

@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
