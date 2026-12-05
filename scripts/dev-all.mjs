import { spawn } from 'node:child_process';
import net from 'node:net';

const children = [];
let shuttingDown = false;

function waitForPort(host, port, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const socket = net.createConnection({ host, port });
      socket.once('connect', () => {
        socket.end();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${host}:${port}`));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

function launch(name, command, args) {
  const child = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: process.env,
  });

  const prefix = `[${name}] `;
  child.stdout.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) console.log(`${prefix}${line}`);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) console.error(`${prefix}${line}`);
    }
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`${prefix}Exited with code ${code}`);
    }
  });

  children.push(child);
  return child;
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nShutting down all Ruchi Foodline services...');
  for (const child of children) {
    try {
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('Starting Embedded PostgreSQL...');
launch('pg', 'node', ['database/embedded-pg.mjs']);

await waitForPort('127.0.0.1', 5432);
console.log('PostgreSQL ready on port 5432. Launching AI Engine, NestJS API, and Web Portals...');

launch('ai-engine', 'python', ['-m', 'uvicorn', 'app.main:app', '--app-dir', 'ai-engine', '--port', '8000', '--reload']);
launch('nestjs-api', 'npm', ['--workspace=backend/nestjs-api', 'run', 'start:dev']);
launch('customer-web', 'npm', ['--workspace=apps/customer-web', 'run', 'dev']);
launch('admin-dashboard', 'npm', ['--workspace=apps/admin-dashboard', 'run', 'dev']);
launch('distributor-portal', 'npm', ['--workspace=apps/distributor-dashboard', 'run', 'dev']);
