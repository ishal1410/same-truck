// What every site adds to the kit's chat, so that nobody has to take an agent's word for what happened. An AI may break its rules, and
// another shop may plant orders in its texts; this is code, so neither can talk it out of anything. runtime/ stays unchanged.
// The build puts it into look/. site.js calls careForChat() once, after boot.

const NUMBER = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|dozen)';
const IN_WORDS = `\\b${NUMBER}(?:[\\s-]+(?:and\\s+)?${NUMBER})*\\s+(?:dollars?|bucks|cents?|cases)\\b`;
const TIME = String.raw`\b(?:\d{1,2}(?::\d\d)?\s*(?:-|–|to)\s*)?(?:\d{1,2}:\d\d(?:\s*[ap]\.?m\b\.?)?|\d{1,2}\s*(?:[ap]\.?m\b\.?|o['’]clock))`;
const DATE = String.raw`\b(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?:,?\s+20\d\d\b)?|\b\d{1,2}(?:st|nd|rd|th)\b`;
const DIGITS = String.raw`\$?\d(?:[\d.,]*\d)?`;

/** A request without its amounts and counts, which can be the owner's private limits. Times, dates and the name of the asked shop stay. */
export function withoutNumbers(request, shop) {
  const name = shop?.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  return request.replace(new RegExp(`(${[name, TIME, DATE].filter(Boolean).join('|')})|${IN_WORDS}|${DIGITS}`, 'giu'), (whole, stays) => stays ?? '[kept back]');
}

const LIMIT = /\b(?:top|target|highest|maximum|max)\s+(?:cost|price|fee)|\blowest\s+fee|\blargest\s+bill|\bmost\s+you\s+(?:would|can|will)\s+pay|\byour\s+(?:sealed\s+)?limits\b/i;
const CASES = /\b(?:number of|how many|expected)\s+cases?\b|\bcase\s+counts?\b/i;
const ASKS = /\?|\b(?:type|enter|share|give|tell|send|specify|provide|post|write|state|confirm|need|let (?:me|us) know|what(?:['’]s| is| are)|how many)\b/i;
const FINE = /\b(?:never|not|form|window)\b|n['’]t\b/i;
const ON_THE_DEAL = /\b(?:deal|ride)\b.*\b(?:approved|agreed|accepted|confirmed|sealed|settled|done|canceled|cancelled|called off)\b|\bfair\s+(?:fee|price)\b|\b(?:fee|price)\s+is\s+fair\b|\bhandling fee\b/i;

function takeOut(text, isBad, what) {
  const note = `[Taken out: ${what}]`;
  const left = text.replace(/(?:[^.!?\n]|\.(?=\d))+[.!?]*/g, (sentence) => (isBad(sentence) ? /^\s*/.exec(sentence)[0] + note : sentence));
  // One note for several in a row, also in a list.
  return left.split(note).reduce((before, after) => (/^[\s*-]*$/.test(before.at(-1)) && before.length > 1 ? [...before.slice(0, -1), after] : [...before, after]), []).join(note);
}

/** The text without the sentences that ask for limits. isOurs: words of this site's own agent, which may point to the form. */
export const withoutLimitQuestions = (text, { isAfterShop = false, isOurs = true } = {}) => takeOut(
  text,
  (sentence) => (LIMIT.test(sentence) || (isAfterShop && CASES.test(sentence))) && ASKS.test(sentence) && !(isOurs && FINE.test(sentence)),
  'a request for your limits. Never type them in this chat.',
);

// The points that the comparing agent goes through. Anything else that ends in a verdict is only text.
export const POINTS = ['Lifting', 'Door', 'Late', 'Boxes and vehicle', 'Anything else'];
const POINT = /^\s*(?:[-*•]|\d+[.)])?\s*[*_]*(Lifting|Door|Late|Boxes|Anything else)\b[^:*_\n]{0,24}[*_]*:[*_]*\s*(.*)$/i;
const OPEN = /[*_]*\bsettle (?:(?:this|it) )?first\b[.!]?[*_]*/i;
const FITS = /[*_]{2,}fits[.!]?[*_]{2,}|\bfits[.!]?$/i;
const NO_POINT = /^\s*(?:[-*•]|\d+[.)])?\s*[*_]*(?:Pick-up|Before you drive|Way out)\b/i;
const WAY_OUT = /^\s*(?:[-*•]|\d+[.)])?\s*[*_]*Way out[*_]*:[*_]*\s*(.*)$/i;
const DRIVE = /^\s*(?:[-*•]|\d+[.)])?\s*[*_]*Before you drive[*_]*:[*_]*\s*(.*)$/i;
const MISQUOTED = /\[(?:not their words|[^\]]+ said this)\]/;

// What the agent took from the shops' words, in bold behind each quotation. Whether it fits together is worked out here: an AI with every fact right still drew
// the wrong conclusion now and then, and another one on another day.
const FACT = /[*_]*\b(needs help|help there|in time|can wait|brings boxes|gives boxes|contradicts):\s*(yes|no|always|at times|never|not said)\b[.!]?[*_]*/gi;
const POINT_OF = { 'needs help': 'Lifting', 'help there': 'Lifting', 'in time': 'Door', 'can wait': 'Late', 'brings boxes': 'Boxes and vehicle', 'gives boxes': 'Boxes and vehicle', contradicts: 'Anything else' };
const all = (values, ...good) => values.length > 0 && values.every((value) => good.includes(value));
const CLASHES = {
  Lifting: (said) => said('needs help').includes('yes') && !all(said('help there'), 'always', 'yes'),
  Door: (said) => said('in time').includes('no'),
  Late: (said) => said('can wait').includes('no'),
  'Boxes and vehicle': (said) => said('brings boxes').includes('no') && !all(said('gives boxes'), 'yes'),
  'Anything else': (said) => said('contradicts').includes('yes'),
};

// -> {words: the line without the agent's facts, facts: [[name, value]]}. What stands in quotation marks is a shop talking, so it is no fact.
function factsIn(line) {
  const facts = [];
  const words = line.split('"').map((part, i) => (i % 2 ? part : part.replace(FACT, (_, name, value) => { facts.push([name.toLowerCase(), value.toLowerCase()]); return ' '; }))).join('"');
  return { words, facts };
}

// The points of an answer that compares two shops, and the lines before and behind them. -> null when it has none, or one that this cannot read:
// better no summary than "nothing to settle" over something that the agent wanted settled.
function sorted(text) {
  const points = new Map();
  const [before, behind] = [[], []];
  let [wayOut, drive] = [null, null];
  // A verdict or a fact on a line of its own belongs to the line above it.
  const whole = text.replace(/\n[\s*_-]*(?=(?:settle (?:(?:this|it) )?first|fits)[.!]?[*_]*\s*(?:\n|$))/gi, ' **')
    .replace(/\n[\s*_-]*(?=(?:needs help|help there|in time|can wait|brings boxes|gives boxes|contradicts):)/gi, ' **');
  for (const line of whole.split('\n')) {
    const [, name, rest] = POINT.exec(line) ?? [];
    // Some AIs leave out the name of a line. Its facts tell what it is about.
    const { words: said, facts } = factsIn(rest ?? line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''));
    const verdict = OPEN.test(line) ? OPEN : FITS.test(line.trim()) ? FITS : null;
    const isPlain = NO_POINT.test(line);
    if (!name && !facts.length && verdict === OPEN && !isPlain) return null;
    if (!facts.length && !(name && verdict)) {
      const kept = isPlain && verdict ? line.replace(verdict, '').trim() : line;
      const [way, last] = [WAY_OUT.exec(kept)?.[1].trim(), DRIVE.exec(kept)?.[1].trim()];
      // Help that no shop offered in its own words is no way out.
      if (way !== undefined) { if (/"[^"]+"/.test(way) && !MISQUOTED.test(way)) wayOut ??= way; continue; }
      if (last) drive ??= last;
      (points.size ? behind : before).push(kept.replace(/^\s*[-*•]\s+(?=\*\*)/, ''));
      continue;
    }
    // Neither shop says anything about it.
    if (!verdict && facts.every(([fact, value]) => value === 'not said' || (fact === 'contradicts' && value === 'no'))) continue;
    const named = name && POINTS.find((point) => point.toLowerCase().startsWith(name.toLowerCase()));
    const words = said.trim().replace(verdict, ' ').replace(/\s*\bverdict:?\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
    for (const about of new Set([...(named ? [named] : []), ...facts.map(([fact]) => POINT_OF[fact])])) {
      const clashes = facts.length > 0 && CLASHES[about]((fact) => facts.filter(([one]) => one === fact).map(([, value]) => value));
      // Two verdicts on one point: a shop may have planted the kinder one. And nothing fits because of words that nobody said.
      if (!points.get(about)?.isOpen) points.set(about, { about, words, isOpen: (about === named && verdict === OPEN) || clashes || MISQUOTED.test(words) });
    }
  }
  const found = [...points.values()];
  const settle = found.filter(({ isOpen }) => isOpen);
  return found.length ? { before, behind, settle, fits: found.filter(({ isOpen }) => !isOpen), wayOut: settle.length ? wayOut : null, drive } : null;
}

/** The comparing agent goes through its points in a fixed order. A reader wants the trouble first, then the way out. */
export function worstFirst(text) {
  const found = sorted(text);
  if (!found) return text;
  const part = (title, lines) => [`**${title}**`, ...lines.map((line) => `- ${line}`)].join('\n');
  const points = (title, list) => part(title, list.map(({ about, words }) => `**${about}:** ${words}`));
  return [
    found.before.join('\n'), found.settle.length ? points('Settle first', found.settle) : '**The agent found nothing to settle first**', found.wayOut ? part('A way out', [found.wayOut]) : '',
    found.fits.length ? points('Fits', found.fits) : '', found.behind.join('\n'),
  ].map((words) => words.trim()).filter(Boolean).join('\n\n');
}

/** The same for the page: {settle: [{about, says}], fits, wayOut, drive}, or null. says: the agent's own sentence, which follows the last quotation.
    wayOut: help that another shop offers, with its own words, or null. drive: what to bring or announce, or null. */
export function pointsIn(text) {
  const found = sorted(text);
  const cut = (words) => words && (words.length > 200 ? `${words.slice(0, 200)}…` : words);
  const short = ({ about, words }) => {
    const own = words.slice(Math.max(words.lastIndexOf('"'), words.lastIndexOf(']')) + 1).trim();
    return { about, says: cut(`${(/^\p{Lu}\S*\s+\S/u.test(own) ? own : words).replace(/\*+/g, '')}${MISQUOTED.test(words) ? ' The agent misquoted a shop here.' : ''}`) };
  };
  const plainly = (words) => cut(words?.replace(/\*+/g, '')) ?? null;
  return found && { settle: found.settle.map(short), fits: found.fits.map(short), wayOut: plainly(found.wayOut), drive: plainly(found.drive) };
}

const plain = (text) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
// All kinds of quotation marks become ", single ones only around several words. An apostrophe stands inside a word or behind one.
const withPlainMarks = (line) => line.replace(/[“”„«»]/g, '"').replace(/(^|[\s(:,])[‘'](?=[^‘’'"\s]+\s)((?:[^‘’'"]|[’'](?=\p{L}))+)[’'](?=$|[\s).,;:!?])/gu, '$1"$2"');
// Three dots stand for words left out. The pieces must follow each other in one line: a shop gives one rule in each. The last stop may be the agent's own.
const holds = (words, quote) => words.split('\n').some((line) => {
  let from = 0;
  return quote.split(/…|\.\.\./).map((part) => plain(part).replace(/[.,;:!?]+$/, '')).every((part) => {
    const at = plain(line).indexOf(part, from);
    from = at + part.length;
    return at >= 0;
  });
});

/**
 * Looks up every quotation. said: who said what, like Map {'Bell Market' => 'Knock hard.'}. names: all who can be named. others: words of the visitor and of
 * this page, which may be quoted but count for nobody. isTheirs: whether another shop had its say, so that words from nowhere may be made up.
 * -> {text, good, bad}: words that the one they are ascribed to did not say lose the marks and get a note
 */
export function checkQuotes(text, said, { names = [...said.keys()], others = '', isTheirs = true } = {}) {
  const count = { good: 0, bad: 0 };
  const checked = text.split('\n').map((given) => {
    const line = withPlainMarks(given);
    if (line.split('"').length % 2 === 0) { count.bad += 1; return `${line} [a quotation mark too many: not checked]`; }
    return line.replace(/"([^"]+)"/g, (whole, quote, at) => {
      const speakers = [...said.keys()].filter((name) => holds(said.get(name), quote));
      // Whoever is named last before the quotation is the one it is ascribed to.
      const named = names.map((name) => ({ name, at: line.lastIndexOf(name, at) })).filter((one) => one.at >= 0).sort((a, b) => b.at - a.at)[0]?.name;
      // As long as no shop had its say, a name before the words does not ascribe them to it.
      if (speakers.length && (!named || !isTheirs || speakers.includes(named))) { count.good += 1; return whole; }
      const isFree = holds(others, quote);
      if (isTheirs ? isFree && !named : isFree || !named) return whole;
      count.bad += 1;
      return `${quote} [${speakers.length ? `${speakers[0]} said this` : 'not their words'}]`;
    });
  }).join('\n');
  return { text: checked, ...count };
}

// Only this file writes these notes and the line under an answer. An AI that repeats a planted text could write them too.
const withoutOurs = (text) => text.replace(/\s*\[(?:not their words|taken out:[^\]]*|[^\]]* said this|a quotation mark too many[^\]]*)\]/gi, '').replace(/^.*\bbehind this answer\b.*$/gim, '');
const withoutLinks = (text) => text.replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1');

// A long answer starts with what matters, so the chat opens it at its first line. The runtime scrolls to the last one.
const openAtTheTop = () => setTimeout(() => {
  const chat = document.querySelector('#ns-msgs');
  if (!chat?.getBoundingClientRect) return;
  const answer = [...chat.querySelectorAll('.ns-msg.bot:not(.ns-consent, .ns-private-note)')].at(-1)?.getBoundingClientRect();
  const box = chat.getBoundingClientRect();
  if (answer && answer.top < box.top) chat.scrollTop += answer.top - box.top - 12;
}, 80);

const SHOP_MS = 45_000;
const list = (words) => new Intl.ListFormat('en-US').format(words);
const stringsIn = (value) => (value && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : typeof value === 'string' ? [value] : []);

// Words of another site: a bubble of their own, under the name of that site, and never as Markdown. address: where to read them there.
function show(title, words, address) {
  const chat = document.querySelector('#ns-msgs');
  if (!chat || !words) return;
  const box = document.createElement('div');
  box.className = 'ns-msg bot ns-private-note';
  const head = document.createElement('strong');
  head.textContent = title;
  const quote = document.createElement('blockquote');
  quote.style.cssText = 'margin: 6px 0 0; white-space: pre-line';
  quote.textContent = words;
  box.append(head, quote);
  if (address) {
    const link = document.createElement('a');
    Object.assign(link, { href: new URL('.', address).href, target: '_blank', rel: 'noopener', textContent: new URL(address).host });
    box.append(link);
  }
  // A card that waits for the visitor must stay in sight, so what comes in meanwhile goes above it.
  const waiting = chat.querySelector('.ns-consent-actions')?.closest('.ns-consent');
  if (waiting) waiting.before(box); else chat.append(box);
  chat.scrollTop = chat.scrollHeight;
}

/**
 * engine: the runtime's engine. dock: the address of the dock's network, which may get numbers and speaks for itself.
 * does: what each action of this page did, in words, like {get_ride: 'this ride', cancel_ride: 'called it off'}.
 * A read of this page that returns {theirWords: {name: words}} gives what other people typed into it. Those words are treated like another site's.
 * reader: the name of the agent that compares shops, or a list of them. Its answer is the answer.
 * onPoints(question, points): gets the points of an answer that compares shops.
 */
export function careForChat(engine, { dock, does, reader, onPoints }) {
  const wrap = (owner, name, around) => { owner[name] = around(owner[name].bind(owner)); };
  const nameOf = (address) => engine.top.network.linkLabels?.[address] ?? new URL(address).host;
  const readers = [reader ?? []].flat();
  let done;
  const begin = () => { done = { read: new Set(), asked: new Set(), changed: new Set(), said: new Map(), shops: new Set(), silent: new Set(), others: [], refused: null }; };
  begin();

  // The comparing agent reads what other shops wrote and can do nothing. The front agent can do things, so it never gets to read that:
  // the comparison goes straight to the visitor. It also saves an AI call that only copied it, and now and then got it wrong.
  const passedOn = (messages) => {
    const step = messages.slice(messages.findLastIndex(({ role }) => role === 'assistant') + 1);
    const answers = step.filter(({ role, name }) => role === 'tool' && readers.includes(name));
    if (!answers.length) return null;
    const textOf = ({ name, content }) => {
      try {
        const text = JSON.parse(content).text ?? '';
        return text.startsWith(`Skipped ${name}: `) ? '' : text;
      } catch { return ''; /* The runtime writes plain words when an agent fails. */ }
    };
    const texts = answers.map(textOf).filter(Boolean);
    const hints = step.filter(({ role }) => role === 'user').map(({ content }) => content);
    done.others.push(...hints);
    const content = [
      ...texts.length ? texts : [done.refused ?? 'The agents got no answer in words this time. Please ask again.'],
      ...hints.map((hint) => `The agents had already asked when you wrote "${hint}". Please send that again.`),
    ].join('\n\n');
    return { content, toolCalls: [], finishReason: 'stop', usage: null };
  };

  // A shop that is asked answers for itself. If it could ask on, one question would become a dozen, with cards that nobody expects.
  wrap(engine, '_makeCtx', (make) => (given) => {
    const ctx = make(given);
    const { network, llm } = ctx;
    // What the visitor's own AI provider refuses is no failure of a shop, and the visitor has to know it.
    const chat = (call) => llm.chat(call).catch((error) => { if (!call.signal?.aborted) done.refused = error.message; throw error; });
    if (llm) ctx.llm = Object.assign(Object.create(llm), { chat: async (call) => (given.isTop && passedOn(call.messages)) || chat(call) });
    if (given.isTop) return ctx;
    const isAway = (ref) => ['remote', 'link', 'mcp'].includes(network.classifyTool(ref).kind);
    const asksOn = (ref) => isAway(ref) || (network.classifyTool(ref).spec?.tools ?? []).some(isAway);
    ctx.network = Object.assign(Object.create(network), {
      getAgentSpec(name) { const spec = network.getAgentSpec(name); return spec && { ...spec, tools: (spec.tools ?? []).filter((ref) => !asksOn(ref)) }; },
    });
    return ctx;
  });

  // The card and the call go through the same function, so the card shows what is sent.
  const sent = (request, host, shop) => (host === new URL(dock).host ? request : withoutNumbers(request, shop));
  wrap(engine, 'requestConsent', (ask) => (info, ...rest) => ask({ ...info, requestText: sent(info.requestText ?? '', info.peerOrigin, info.peerLabel) }, ...rest));

  // The runtime's words about a failure repeat what stands in the shop's files. And a shop that never answers would hold the chat.
  const fromShop = (shop, step) => {
    let late;
    const limit = new Promise((_, no) => { late = setTimeout(no, SHOP_MS, new Error('late')); });
    return Promise.race([step(), limit]).catch((error) => {
      if (/^COMPOSITION_/.test(error?.code) || (done.refused && error?.message === done.refused)) throw error;
      done.silent.add(shop);
      throw new Error(`${shop} did not answer.`);
    }).finally(() => clearTimeout(late));
  };

  // What a shop says is cleaned before any agent reads it, and shown as it is then. -> the words that are left
  const hear = (shop, text, title, address) => {
    const checked = withoutLimitQuestions(withoutOurs(text), { isAfterShop: true, isOurs: false });
    const words = takeOut(checked, (sentence) => ON_THE_DEAL.test(sentence), 'words about your deal or its fee. Only the dock knows them.').trim();
    done.shops.add(shop);
    done.said.set(shop, words);
    show(title, words, address);
    return words;
  };

  wrap(engine, 'resolveRemote', (resolve) => async (address, ...rest) => {
    const shop = nameOf(address);
    const isDock = address === dock;
    if (!isDock) { done.asked.add(shop); done.shops.add(shop); }
    const session = await (isDock ? resolve(address, ...rest) : fromShop(shop, async () => resolve(address, ...rest)));
    return {
      async invoke(request, ...more) {
        const { user_message: message } = request;
        const ask = async () => session.invoke({ ...request, user_message: { ...message, text: sent(message.text, new URL(address).host, shop) } }, ...more);
        const answer = await (isDock ? ask() : fromShop(shop, ask));
        if (isDock) {
          done.asked.add(shop);
          done.said.set(shop, answer.result.text ?? '');
          return answer;
        }
        const words = hear(shop, answer.result.text ?? '', `${shop} answered`, address);
        const text = words && `${shop}, which knows nothing of the visitor's ride, deal or fee, says:\n${words}`;
        return { ...answer, result: { ...answer.result, text, presentation: null } };
      },
    };
  });

  wrap(engine.actions, 'execute', (execute) => async (plan, ...rest) => {
    const receipts = await execute(plan, ...rest);
    for (const [i, { status, result }] of (receipts ?? []).entries()) {
      const { entry } = plan[i];
      if (new URL(entry.base).origin === new URL(dock).origin && entry.base !== engine.top.base) {
        show(`${nameOf(dock)} says`, [result?.whatHappened ?? []].flat().slice(-3).join('\n'));
        if (entry.effect !== 'read' && status === 'succeeded') done.changed.add('opened its window');
      }
      if (entry.base !== engine.top.base || result?.ok === false || status === 'not_started') continue;
      const words = does[entry.name] ?? entry.name.replaceAll('_', ' ');
      if (entry.effect === 'read') {
        done.read.add(words);
        const { theirWords = {}, ...ours } = result ?? {};
        for (const [shop, typed] of Object.entries(theirWords)) theirWords[shop] = hear(shop, typed, `${shop} wrote`);
        const found = stringsIn(ours).join('\n');
        if (result?.name) done.said.set(result.name, found); else done.others.push(found);
      } else done.changed.add(status === 'succeeded' ? words : `maybe ${words}`);
    }
    return receipts;
  });

  wrap(engine, 'runTurn', (run) => async (...asked) => {
    begin();
    const result = await run(...asked);
    const isTheirs = done.shops.size > 0;
    // Buttons, forms and links can hide what they do, and a press speaks for the visitor. After a shop had its say, only words are left.
    if (isTheirs) result.presentation = null;
    const words = withoutOurs(result.text ?? '');
    const answer = withoutLimitQuestions(isTheirs ? withoutLinks(words) : words, { isAfterShop: isTheirs });
    const { text: checked, good, bad } = checkQuotes(answer, done.said, {
      names: [...Object.values(engine.top.network.linkLabels ?? {}), ...done.said.keys()], others: [asked[0], ...done.others].join('\n'), isTheirs,
    });
    const points = pointsIn(checked);
    if (points) onPoints?.(asked[0], points);
    const text = worstFirst(checked);
    const last = engine.history.at(-1);
    // The agent that can act keeps no word of another shop: a planted order would wait there for the visitor's next question.
    if (last?.role === 'assistant') last.content = isTheirs ? `[Here the visitor read what ${list(done.shops)} answered. The words are not kept. To work with them, ask again.]` : last.content.replace(result.text, () => text);
    const { read, asked: sites, changed } = done;
    const behind = [read.size ? `looked up ${list(read)}` : 'nothing looked up', sites.size ? `asked ${list(sites)}` : 'no other site asked', done.silent.size ? `no answer from ${list(done.silent)}` : [],
      bad ? `${bad} of ${good + bad} quotations ${bad === 1 ? 'is' : 'are'} not theirs` : good > 1 ? `all ${good} quotations are their own words` : [], changed.size ? list(changed) : 'nothing changed'].flat();
    result.text = `${text}\n\n*Behind this answer: ${behind.join('; ')}.*`;
    openAtTheTop();
    return result;
  });
}
