// The last steps for every site, shared by build.mjs (our own five) and make-shop.mjs (anyone's shop).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const at = (...parts) => join(import.meta.dirname, '..', ...parts);
const LOOK = ['tokens.css', 'components.css', 'first-screen.css', 'chat.css', 'chat-access.js', 'fonts', 'art'];
const TEXT = /\.(html|css|js|mjs|json|hocon|svg|txt|md)$/;
// A visitor may bring any AI provider, also one that runs on their own computer.
const ANY_AI = 'https: http://localhost:* http://127.0.0.1:*';

export const fillIn = (text, values) => text.replace(/%([A-Z]+)%/g, (whole, name) => values[name.toLowerCase()] ?? whole);

const textFilesIn = (out) => readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  .filter((file) => !file.startsWith(join(out, 'runtime')) && TEXT.test(file));

// Public agent files are readable from every site. Everything else keeps the browser's normal rules.
function headers(network, partners) {
  const forFrames = [
    "default-src 'self'", `connect-src 'self' ${ANY_AI}`,
    `frame-src 'self' ${partners.join(' ')}`.trim(), "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'", "script-src 'self'",
    "worker-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  // In a frame of another site a visitor could be made to click on what they do not see. Only the bridge is made for frames.
  const policy = `${forFrames}; frame-ancestors 'none'`;
  const open = ['agent-manifest.json', `${network}.network.json`, 'links.json', 'agent-mcp.json', '.well-known/nsdeploy.json', '.well-known/nsdeploy-agent.json'];
  return [
    '/*', `  Content-Security-Policy: ${policy}`, '  X-Content-Type-Options: nosniff', '  Referrer-Policy: strict-origin-when-cross-origin',
    ...open.flatMap((file) => [`/${file}`, '  Access-Control-Allow-Origin: *']),
    '/bridge/*', '  ! Content-Security-Policy', `  Content-Security-Policy: ${forFrames}`,
    '/runtime/sandbox-worker.js', '  ! Content-Security-Policy',
    "  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'", '',
  ].join('\n');
}

// values fill the %NAMES% in the site's own files. partners are the sites whose pages this one may frame.
export function finishSite(out, { values = {}, partners, live }) {
  for (const name of LOOK) cpSync(at('design', name), join(out, 'look', name), { recursive: true });
  cpSync(at('kit/chat-care.js'), join(out, 'look/chat-care.js'));
  cpSync(at('vendor/agentify-website/runtime'), join(out, 'runtime'), { recursive: true });
  for (const file of textFilesIn(out)) {
    const before = readFileSync(file, 'utf8');
    const after = fillIn(before, values);
    if (after !== before) writeFileSync(file, after);
  }

  const hocon = readdirSync(out).find((name) => name.endsWith('.hocon'));
  if (hocon) {
    execFileSync(process.execPath, [
      at('vendor/agentify-website/scripts/build_network.mjs'), join(out, hocon), '--manifest', join(out, 'agent-manifest.json'),
    ], { stdio: 'inherit' });
  }
  writeFileSync(join(out, '_headers'), headers(hocon ? basename(hocon, '.hocon') : 'network', partners));

  for (const file of textFilesIn(out)) {
    const text = readFileSync(file, 'utf8');
    const left = text.match(/%[A-Z]{2,}%/);
    if (left) throw new Error(`${relative(out, file)} still holds ${left[0]}`);
    if (live && /localhost|127\.0\.0\.1/.test(text)) throw new Error(`${relative(out, file)} names this computer`);
  }
  console.log(`built ${out}${hocon ? '' : ' (no agent network yet)'}${existsSync(join(out, 'index.html')) ? '' : ' (no page yet)'}`);
}
