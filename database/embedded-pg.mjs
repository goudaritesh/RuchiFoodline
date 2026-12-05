import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = process.env.PGLITE_DATA_DIR || path.resolve('database/.pglite-data');
const port = Number(process.env.PGPORT || 5432);
const host = process.env.PGHOST || '127.0.0.1';

fs.mkdirSync(dataDir, { recursive: true });

const db = new PGlite(dataDir);
await db.waitReady;

const server = new PGLiteSocketServer({
  db,
  port,
  host,
  maxConnections: 50,
});

await server.start();
console.log(`[Embedded PostgreSQL] Listening on postgresql://postgres:postgres@${host}:${port}/ruchi_foodline (dataDir=${dataDir})`);

const shutdown = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
