// Serves design/chat.html with the kit's real runtime, unchanged, and a pretend model that always gives one answer.
// node design/work/chat-server.mjs [port], then open http://127.0.0.1:8790/chat.html
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
const KIT = fileURLToPath(new URL('../../vendor/agentify-website/', import.meta.url)).replaceAll('\\', '/')
const DESIGN = fileURLToPath(new URL('..', import.meta.url)).replaceAll('\\', '/')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const ANSWER = 'Two sample shops near you have a truck. **Bell & Daughters Market** is 18 miles away and its truck comes on Tuesday. Cottonwood Foods is 22 miles away, on Thursday.'
const wait = ms => new Promise(r => setTimeout(r, ms))

const network = { metadata: { description: 'Ask about the ride.', sample_queries: [] }, llm_config: { model_name: 'pretend' }, max_steps: 4, commondefs: { replacement_strings: {} }, tools: [{ name: 'dock_clerk', function: { description: 'Explains the dock.' }, instructions: 'Explain the dock.', tools: [] }] }
const manifest = port => ({
  brand: 'Same Truck', theme: { primary: '#9c1a30' },
  networks: [{ name: 'same_truck', front_man: 'dock_clerk', hocon: './same_truck.network.json', description: 'Ask about the ride.', sample_queries: [] }],
  llm_router: { base_url: `http://127.0.0.1:${port}/v1`, publisher_funded: true, mock: false },
  allowed_peers: [], peer_policy: { mode: 'closed', deny_origins: [] }, deployment: { mode: 'static' },
  actions: { version: 1, module: './site-actions.js', agentTools: ['seal_limits'] },
})
const ACTIONS = `export default function registerActions(actions) { actions.register({ name: 'seal_limits', description: 'Seal the limits in the form.', effect: 'irreversible', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, execute: () => ({ ok: true }) }) }
export { registerActions }`
// The template's words, filled in. The rest of site.js stays as the kit wrote it.
const WORDS = `
import { chatAccess } from './chat-access.js';
AssistantMount.GREETING = 'I can find the shops where a truck stops, ask them for you, and explain the rules.';
AssistantMount.DIALOGS = { seal_limits: { title: 'Seal your limits?', sentence: 'The dock reads them now, and again when the deal is worked out. In between they stay locked.', confirm: 'Seal my limits', decline: 'Not yet' } };
AssistantMount.reviewDetails = () => ({ 'Cases each week': 14, 'Order value': '$420', 'Top cost': '$4.00 a case', 'Days': 'Tuesday, Thursday', 'Pick-up time': 'Midday, afternoon', 'Farthest drive': '30 miles' });
const startKit = AssistantMount.start;
AssistantMount.start = async () => { const engine = await startKit(); if (engine) chatAccess(); return engine; };
`
export function serve(port = 8790) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const send = (type, body) => { res.writeHead(200, { 'content-type': type }); res.end(body) }
    try {
      if (path === '/v1/chat/completions') {
        await wait(1500)
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(`data: ${JSON.stringify({ model: 'pretend', choices: [{ index: 0, delta: { role: 'assistant', content: ANSWER } }] })}\n\n`)
        res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`)
        return res.end('data: [DONE]\n\n')
      }
      if (path === '/agent-manifest.json') return send(TYPES['.json'], JSON.stringify(manifest(port)))
      if (path === '/same_truck.network.json') return send(TYPES['.json'], JSON.stringify(network))
      if (path === '/site-actions.js') return send(TYPES['.js'], ACTIONS)
      if (path === '/script.js') return send(TYPES['.js'], 'export class App {}')
      if (path === '/site.js') return send(TYPES['.js'], (await readFile(KIT + 'templates/site.js', 'utf8')).replace('// Boot only in a browser.', m => WORDS + m))
      const file = (/^\/(runtime|bridge)\//.test(path) ? KIT : DESIGN) + path.slice(1)
      if (file.includes('..')) throw new Error('no')
      send(TYPES[extname(file)] || 'application/octet-stream', await readFile(file))
    } catch { res.writeHead(404); res.end('Not found') }
  })
  return new Promise(ready => server.listen(port, '127.0.0.1', () => ready(server)))
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await serve(Number(process.argv[2]) || 8790)
