// Serves a built shop as its host does, with the headers of its _headers file.
// By hand: node tests/serve.mjs <plum|tansy|bell|cottonwood> [...]
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const root = join(import.meta.dirname, '..');
export const SITES = JSON.parse(readFileSync(join(root, 'sites.config.json'), 'utf8')).local;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// "/path" or "/folder/*" starts a block, "Name: value" sets a header in it, "! Name" takes one away.
function headersFor(rules, path) {
  const headers = {};
  let applies = false;
  for (const line of rules.split('\n').filter(Boolean)) {
    if (!line.startsWith(' ')) applies = line === path || (line.endsWith('/*') && path.startsWith(line.slice(0, -1)));
    else if (applies && line.trim().startsWith('! ')) delete headers[line.trim().slice(2)];
    else if (applies) {
      const [, name, value] = /^\s+([^:]+): (.*)$/.exec(line);
      headers[name] = value;
    }
  }
  return headers;
}

/** log gets every request whole: {method, url, headers, body}. */
export function serve(site, log = []) {
  const folder = join(root, 'dist/local', site);
  const rules = readFileSync(join(folder, '_headers'), 'utf8');
  const server = createServer(async (asked, reply) => {
    let body = '';
    for await (const part of asked) body += part;
    log.push({ method: asked.method, url: asked.url, headers: asked.headers, body });
    const { pathname } = new URL(asked.url, SITES[site]);
    const path = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    try {
      const file = readFileSync(join(folder, normalize(decodeURIComponent(path))));
      reply.writeHead(200, { ...headersFor(rules, path), 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(file);
    } catch {
      reply.writeHead(404).end();
    }
  });
  return new Promise((ready, failed) => { server.once('error', failed).listen(new URL(SITES[site]).port, 'localhost', () => ready(server)); });
}

if (import.meta.main) for (const site of process.argv.slice(2)) { await serve(site); console.log(`${site}: ${SITES[site]}`); }
