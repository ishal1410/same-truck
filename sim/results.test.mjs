// Runs the whole simulation once more, which is why it has a file of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate } from './run.mjs';

test('results.json, which the page shows, is what the rules and the made-up weeks give today', () => {
  const saved = JSON.parse(readFileSync(new URL('results.json', import.meta.url), 'utf8'));
  const now = JSON.parse(JSON.stringify(simulate({ weeks: saved.weeks, leakWeeks: saved.leak.weeks })));
  assert.deepEqual(now, saved, 'run: node sim/run.mjs');
});
