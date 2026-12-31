// Runs the dock on this computer: node sites/dock/dev.mjs [any `wrangler dev` options]
// Wrangler picks up SAMPLE_LIMITS from the environment because wrangler.jsonc lists it as a required secret. A value that is
// already there comes first; the tests use that.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

spawn(process.execPath, [path('../../node_modules/wrangler/bin/wrangler.js'), 'dev', ...process.argv.slice(2)], {
  cwd: path('.'),
  stdio: 'inherit',
  env: {
    ...process.env,
    SAMPLE_LIMITS: process.env.SAMPLE_LIMITS ?? JSON.stringify(JSON.parse(readFileSync(path('sample-limits.local.json'), 'utf8'))),
    WRANGLER_SEND_METRICS: 'false',
  },
}).on('exit', (code) => process.exit(code ?? 1));
