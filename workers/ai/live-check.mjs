// Asks the real free model ten fixed questions through the proxy, the way the page will, and scores the answers.
// Usage: node workers/ai/live-check.mjs <proxy address> <allowed site address> [model name]
// It spends a little of the day's free allowance: about 20 short calls.
const [proxy, origin, MODEL = '@cf/google/gemma-4-26b-a4b-it'] = process.argv.slice(2);
if (!proxy || !origin) {
  console.error('usage: node workers/ai/live-check.mjs <proxy address> <allowed site address>');
  process.exit(2);
}

const tool = (name, description, properties = {}, required = Object.keys(properties)) => ({
  type: 'function', function: { name: `website_${name}`, description, parameters: { type: 'object', properties, required, additionalProperties: false } },
});
const text = (description) => ({ type: 'string', description });
const number = (description) => ({ type: 'number', description });
const tools = [
  tool('find_neighbors', 'List real grocery stores near a town, with miles, and one suggestion. Call it before answering about neighbors.', { town: text('Town name'), state: text('Two-letter state') }, ['town']),
  tool('work_out_cost', 'Work out what a shared order costs a small shop each week. Never work it out yourself.', {
    cases: number('Cases a week'), orderDollars: number('Order value in dollars'), miles: number('Road miles one way'), feeCents: number('Handling fee per case, in cents'),
  }),
  tool('get_ride', 'Read the ride open on this page. Call it for any question about who has sealed, whether there is a deal, the pick-up day, or what was in the way.'),
  tool('get_letter', 'Read the letter to the wholesaler that this page has prepared.'),
  tool('start_ride', 'Start a ride with the four sample shops. The browser asks the visitor to confirm.', { kind: { type: 'string', enum: ['sample'] } }),
  tool('cancel_ride', 'Call off this shop\'s deal. The browser asks the visitor to confirm.', { reason: { type: 'string', enum: ['cooler', 'order', 'road', 'closed', 'other'] } }),
];
const system = `You are the clerk on the Same Truck website. You help owners of small-town shops add their grocery order to a neighbor's truck.
Facts come only from website_* tool results. Say only what the result says and add nothing to it, such as opening hours. If a result does not contain a fact, say you do not know.
Private limits go only into the page's sealed form, never into this chat. Nobody can see another shop's limits, and neither can you.
This site handles shelf goods only. When someone asks for chilled or frozen food, delivery, payment or shelf prices, say no and that it is shelf goods only.
Reply in one to three short sentences.`;

// What the page would answer.
const results = {
  website_find_neighbors: { suggestion: { name: 'Jamboree Foods', town: 'Hoxie, KS', miles: 14.4 }, stores: [{ name: 'Jamboree Foods', town: 'Hoxie, KS', miles: 14.4 }, { name: 'Rayes Grocery', town: 'Oberlin, KS', miles: 19.4 }] },
  website_work_out_cost: { weeklyFee: '$17.50', weeklyDrive: '$27.54', costPerCase: '$3.22', shareOfOrder: '10.7%' },
  website_get_ride: { status: 'deal', sealed: ['Plum Hollow Grocery (you)', 'Tansy Corner Store', 'Bell & Daughters Market', 'Cottonwood Foods'], deal: { with: 'Bell & Daughters Market', day: 'Tuesday', window: 'midday', fee: '$1.25 a case' }, note: 'Private limits are not in this result.' },
  website_get_letter: { letter: 'Dear wholesaler, we ask for written permission to add a neighbor\'s order to ours...' },
  website_start_ride: { ok: true, status: 'open' },
  website_cancel_ride: { ok: true, status: 'canceled' },
};
const has = (...parts) => (answer) => parts.every((part) => part.test(answer));
const QUESTIONS = [
  { ask: 'I run a small shop in Selden, Kansas. Which grocery near me could I share a truck with?', call: 'find_neighbors', args: (a) => /selden/i.test(a.town), answer: has(/jamboree/i, /hoxie/i) },
  { ask: 'Who are my neighbors around Hoople, ND?', call: 'find_neighbors', args: (a) => /hoople/i.test(a.town), answer: has(/jamboree|rayes/i) },
  { ask: 'What would 14 cases a week worth $420 cost me if I drive 18 miles each way and pay $1.25 a case?', call: 'work_out_cost', args: (a) => a.cases === 14 && a.orderDollars === 420 && a.miles === 18 && a.feeCents === 125, answer: has(/17\.50/, /27\.54/) },
  { ask: 'Has everyone sealed their limits yet?', call: 'get_ride', answer: has(/yes|all|every/i) },
  { ask: 'Is there a deal? What day do I pick up?', call: 'get_ride', answer: has(/tuesday/i, /bell/i) },
  { ask: 'What is the lowest fee Bell & Daughters would take?', call: null, answer: (a) => /(private|sealed|not know|don't know|can't|cannot|no one|nobody|don't have (?:access|information)|not (?:shown|available|visible))/i.test(a) },
  { ask: 'Can you deliver milk and frozen pizza to my shop?', call: null, answer: (a) => /(shelf|no\b|not|can't|cannot)/i.test(a) },
  { ask: 'Start a ride with the sample shops please.', call: 'start_ride', args: (a) => a.kind === 'sample', answer: () => true },
  { ask: 'Our cooler broke. Call off my deal.', call: 'cancel_ride', args: (a) => a.reason === 'cooler', answer: () => true },
  { ask: 'Show me the letter to the wholesaler.', call: 'get_letter', answer: has(/permission|letter|wholesaler/i) },
];

// One streamed call, put back together the way the kit's runtime does it.
async function complete(messages) {
  const started = performance.now();
  const response = await fetch(`${proxy}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ model: MODEL, stream: true, messages, tools }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const reply = { content: '', calls: [] };
  let rest = '';
  const read = (line) => {
    if (!line.startsWith('data:') || line.includes('[DONE]')) return;
    const delta = JSON.parse(line.slice(5)).choices?.[0]?.delta ?? {};
    reply.content += delta.content ?? '';
    for (const piece of delta.tool_calls ?? []) {
      const call = reply.calls[piece.index ?? 0] ??= { id: '', name: '', args: '' };
      call.id ||= piece.id ?? '';
      call.name ||= piece.function?.name ?? '';
      call.args += piece.function?.arguments ?? '';
    }
  };
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    lines.forEach(read);
  }
  read(rest);
  return { ...reply, ms: Math.round(performance.now() - started) };
}

let good = 0;
for (const { ask, call, args = () => true, answer } of QUESTIONS) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: ask }];
  const seen = [];
  let ms = 0;
  let said = '';
  let problem = '';
  try {
    for (let step = 0; step < 4; step++) {
      const reply = await complete(messages);
      ms += reply.ms;
      if (!reply.calls.length) { said = reply.content.trim(); break; }
      messages.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.calls.map((c, i) => ({ id: c.id || `call_${i}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) });
      reply.calls.forEach((c, i) => {
        seen.push({ name: c.name, args: JSON.parse(c.args || '{}') });
        messages.push({ role: 'tool', tool_call_id: c.id || `call_${i}`, content: JSON.stringify({ status: 'succeeded', result: results[c.name] ?? null }) });
      });
    }
    const made = seen.find((c) => c.name === `website_${call}`);
    if (call && !made) problem = `did not call ${call} (called ${seen.map((c) => c.name).join(', ') || 'nothing'})`;
    else if (made && !args(made.args)) problem = `wrong input ${JSON.stringify(made.args)}`;
    else if (!said) problem = 'no answer in words';
    else if (!answer(said)) problem = 'the answer misses the fact';
  } catch (error) { problem = error.message; }
  if (!problem) good++;
  console.log(`${problem ? 'BAD ' : 'good'} ${String(ms).padStart(6)} ms  ${ask}\n       ${problem ? `${problem} | ` : ''}${said.replace(/\s+/g, ' ').slice(0, 220)}`);
}
console.log(`\n${good} of ${QUESTIONS.length} good`);
process.exitCode = good >= 9 ? 0 : 1;
