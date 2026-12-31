// Builds the sites for their live addresses and puts them on Cloudflare: node deploy.mjs [ai|dock|plum|tansy|bell|cottonwood ...] [--dry-run]
// Needs a Cloudflare sign-in (npx wrangler login) and sites/dock/sample-limits.live.json: one entry per sample shop, ignored by git.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const at = (...parts) => join(import.meta.dirname, ...parts);
const { live } = JSON.parse(readFileSync(at('sites.config.json'), 'utf8'));
const SITES = ['dock', 'plum', 'tansy', 'bell', 'cottonwood'];

const asked = process.argv.slice(2);
const options = asked.filter((word) => word.startsWith('--'));
const names = asked.filter((word) => !word.startsWith('--'));
const unknown = names.find((name) => !(name in live));
if (unknown) throw new Error(`there is no site called "${unknown}"`);

const run = (...args) => execFileSync(process.execPath, args, { cwd: import.meta.dirname, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const deploy = (...args) => run(at('node_modules/wrangler/bin/wrangler.js'), 'deploy', '--autoconfig=false', ...args, ...options);

for (const site of names.length ? names : ['ai', ...SITES]) {
  if (site === 'ai') {
    deploy('--config', at('workers/ai/wrangler.jsonc'), '--var', `ALLOWED_ORIGINS:${SITES.map((name) => live[name]).join(' ')}`);
    continue;
  }
  run(at('build.mjs'), 'live', site);
  const files = ['--assets', at('dist/live', site)];
  if (site !== 'dock') {
    deploy('--name', new URL(live[site]).hostname.split('.')[0], ...files, '--compatibility-date', '2026-12-17');
    continue;
  }
  // The secret goes up with the code, because a deploy without it fails.
  const folder = mkdtempSync(join(tmpdir(), 'same-truck-secret-'));
  try {
    const limits = JSON.stringify(JSON.parse(readFileSync(at('sites/dock/sample-limits.live.json'), 'utf8')));
    writeFileSync(join(folder, 'secrets.json'), JSON.stringify({ SAMPLE_LIMITS: limits }));
    deploy('--config', at('sites/dock/wrangler.jsonc'), ...files, '--secrets-file', join(folder, 'secrets.json'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
