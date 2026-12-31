// Builds the dock and runs its real server on port 8800, with a storage folder of its own.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
export const DOCK = 'http://localhost:8800';
const answers = () => fetch(DOCK).then((reply) => reply.ok, () => false);

// Node runs test files side by side, but there is one port 8800 and one dist folder. Whoever holds port 8809 has them.
async function takeTurn() {
  for (;;) {
    const turn = createServer();
    const free = await new Promise((done) => { turn.once('error', () => done(false)).listen(8809, '127.0.0.1', () => done(true)); });
    if (free) return turn.unref(); // a test file that fails before the dock runs must still end, and free the port
    await pause(300);
  }
}

/** -> stop() */
export async function startDock() {
  const turn = await takeTurn();
  if (await fetch(DOCK).then(() => true, () => false)) throw new Error('port 8800 is already in use');
  execFileSync(process.execPath, [at('../../../build.mjs'), 'local', 'dock']);
  const server = spawn(process.execPath, [
    at('../dev.mjs'), '--port', '8800', '--inspector-port', '0', '--persist-to', mkdtempSync(join(tmpdir(), 'same-truck-page-')), '--assets', at('../../../dist/local/dock'),
  ], { stdio: 'ignore' });
  const stop = async () => {
    spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
    for (let i = 0; i < 50 && await answers(); i++) await pause(100);
    turn.close();
  };
  for (let i = 0; !await answers(); i++) {
    if (i === 450) { await stop(); throw new Error('the dock did not start within 90 seconds'); }
    await pause(200);
  }
  return stop;
}
