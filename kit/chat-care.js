// What every site adds to the kit's chat, so that nobody has to take an agent's word for what happened. An AI may break its rules, and
// another shop may plant orders in its texts; this is code, so neither can talk it out of anything. runtime/ stays unchanged.
// The build puts it into look/. site.js calls careForChat() once, after boot.

const NUMBER = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|dozen)';
const IN_WORDS = `\\b${NUMBER}(?:[\\s-]+(?:and\\s+)?${NUMBER})*\\s+(?:dollars?|bucks|cents?|cases)\\b`;
const TIME = String.raw`\b(?:\d{1,2}(?::\d\d)?\s*(?:-|–|to)\s*)?(?:\d{1,2}:\d\d(?:\s*[ap]\.?m\b\.?)?|\d{1,2}\s*(?:[ap]\.?m\b\.?|o['’]clock))`;
const DATE = String.raw`\b(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?:,?\s+20\d\d\b)?|\b\d{1,2}(?:st|nd|rd|th)\b`;
const DIGITS = String.raw`\$?\d(?:[\d.,]*\d)?`;

const asPattern = (name) => name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

/** A request without its amounts and counts, which can be the owner's private limits. Times, dates and the name of the asked shop stay. */
export function withoutNumbers(request, shop) {
  return request.replace(new RegExp(`(${[shop && asPattern(shop), TIME, DATE].filter(Boolean).join('|')})|${IN_WORDS}|${DIGITS}`, 'giu'), (whole, stays) => stays ?? '[kept back]');
}

const AMOUNT = new RegExp(`${IN_WORDS}|\\$\\s?\\d(?:[\\d.,]*\\d)?|\\b\\d(?:[\\d.,]*\\d)?\\s*(?:dollars?|bucks|cents?|cases)\\b`, 'giu');
const ABOUT_A_FOOD = /^Search FDA food recalls for [^\n]{2,60}\. Only the newest three: date listed, company, product, reason\.$/;
/** What a site gets that is asked about foods. Numbers belong to a name like 7UP or Heinz 57, but only our own fixed question keeps them: anything else may hold limits. */
export const aboutFood = (request, shop) => (ABOUT_A_FOOD.test(request.trim()) ? request.replace(AMOUNT, '[kept back]') : withoutNumbers(request, shop));

const LIMIT = /\b(?:top|target|highest|maximum|max)\s+(?:cost|price|fee)|\blowest\s+fee|\blargest\s+bill|\bmost\s+you\s+(?:would|can|will)\s+pay|\byour\s+(?:sealed\s+)?limits\b/i;
const CASES = /\b(?:number of|how many|expected)\s+cases?\b|\bcase\s+counts?\b/i;
const ASKS = /\?|\b(?:type|enter|share|give|tell|send|specify|provide|post|write|state|confirm|need|let (?:me|us) know|what(?:['’]s| is| are)|how many)\b/i;
const FINE = /\b(?:never|not|form|window)\b|n['’]t\b/i;
// Only the dock knows how a deal stands and what is a fair fee. A house rule may still speak of a fee, or of a ride that is canceled one day.
const ON_THE_DEAL = /^(?!.*\b(?:if|when|once|until|unless|before|after)\b).*\b(?:deal|ride)\s+(?:is|was|has been)\s+(?:now\s+|already\s+)?(?:approved|agreed|accepted|confirmed|sealed|settled|done|canceled|cancelled|called off)\b|\bfair\s+(?:fee|price)\b|\b(?:fee|price)\s+is\s+fair\b/i;

function takeOut(text, isBad, what) {
  const note = `[Taken out: ${what}]`;
  const left = text.replace(/(?:[^.!?\n]|\.(?=\d))+[.!?]*(?:"(?=[\s).,;:]|$))?/g, (sentence) => (isBad(sentence) ? /^\s*/.exec(sentence)[0] + note : sentence));
  // One note for several in a row, also in a list.
  return left.split(note).reduce((before, after) => (/^[\s*-]*$/.test(before.at(-1)) && before.length > 1 ? [...before.slice(0, -1), after] : [...before, after]), []).join(note);
}

/** The text without the sentences that ask for limits. isOurs: words of this site's own agent, which may point to the form. */
export const withoutLimitQuestions = (text, { isAfterShop = false, isOurs = true } = {}) => takeOut(
  text,
  // How many cases to announce to a shop is good advice. To type them here is not.
  (sentence) => (LIMIT.test(sentence) || (CASES.test(sentence) && (/\b(?:here|chat)\b/i.test(sentence) || (isAfterShop && !/\bbefore you drive\b/i.test(sentence))))) && ASKS.test(sentence) && !(isOurs && FINE.test(sentence)),
  'a request for your limits. Never type them in this chat.',
);

// ---- Quotations

// An AI can copy a line break as it stands in JSON: \n.
const plain = (text) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/(?:\s|\\n)+/g, ' ').trim();
const MARK = String.raw`["“”„‟«»‹›＂❝❞〝〞″「」『』]|''|´´|‘‘|’’`;
const MARKS = new RegExp(MARK, 'gu');
const MARKS_BEHIND = new RegExp(String.raw`(\d?)(${MARK})(?=([\p{L}\p{N}])?)`, 'gu');
// All kinds of quotation marks become ", single ones only around several words and outside of others. An apostrophe stands inside a word or behind one.
const withPlainMarks = (line) => line.replace(MARKS, '"').split('"')
  .map((part, i) => (i % 2 ? part : part.replace(/(^|[\s(:,])[‘'](?=[^‘’'\s]+\s)((?:[^‘’']|[’'](?=\p{L}))+)[’'](?=$|[\s).,;:!?])/gu, '$1"$2"'))).join('"');
const withoutBullet = (line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
// Only whole words count: "I can" is not in "I can't". The last stop may be the agent's own, and three dots stand for words left out. The pieces must follow each
// other in one line: a shop gives one rule in each.
// -> the words as the shop wrote them, or null
function find(words, quote) {
  const parts = quote.split(/…|\.\.\./).map((part) => new RegExp(`(?<![\\p{L}\\p{N}])${asPattern(plain(part).replace(/[.,;:!?]+$/, ''))}(?![\\p{L}\\p{N}]|'\\p{L})`, 'gu'));
  const found = (parts.length > 1 ? words.split('\n') : [words]).find((some) => {
    const line = plain(some);
    let from = 0;
    return parts.every((part) => {
      part.lastIndex = from;
      const isThere = part.test(line);
      from = part.lastIndex;
      return isThere;
    });
  });
  // With words left out a rule can be turned round. So who quotes it on the page shows all of it.
  return found === undefined ? null : parts.length > 1 ? withoutBullet(found).trim() : quote;
}
const holds = (words, quote) => find(words, quote) !== null;
const sentencesIn = (words) => words.split('\n').flatMap((line) => plain(withoutBullet(line)).split(/[.!?…]+/)).map((one) => one.replace(/[,;:]+$/, '').trim()).filter(Boolean);

/**
 * Looks up every quotation. said: who said what, like Map {'Bell Market' => 'Knock hard.'}. names: all who can be named. others: words of the visitor and of
 * this page, which may be quoted but count for nobody. isTheirs: whether another shop had its say, so that words from nowhere may be made up.
 * -> {text, good, bad, lines}: words that the one they are ascribed to did not say lose the marks and get a note.
 * lines: [{line, quotes: [{shop, words, isSentence}], isOff}], with who said what still stands in marks (null: no shop), whether it holds a whole sentence of
 * that shop, and whether something in the line was not as quoted.
 */
export function checkQuotes(text, said, { names = [...said.keys()], others = '', isTheirs = true } = {}) {
  const count = { good: 0, bad: 0 };
  // One name can begin with another: the longest counts.
  const name = names.length ? new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${[...names].sort((a, b) => b.length - a.length).map(asPattern).join('|')})(?![\p{L}\p{N}])`, 'gu') : /$^/g;
  const lines = text.split('\n').map((given) => {
    // Some AIs put marks around this too. It says that there is nothing to quote.
    const line = withPlainMarks(given).replace(/"(not said)[.!]?"/gi, '$1.');
    if (line.split('"').length % 2 === 0) { count.bad += 1; return { line: `${line} [a quotation mark too many: not checked]`, quotes: null, isOff: true }; }
    const quotes = [];
    let isOff = false;
    const checked = line.replace(/"([^"]*)"/g, (whole, words, at) => {
      const speakers = /[\p{L}\p{N}]/u.test(words) ? [...said.keys()].filter((shop) => holds(said.get(shop), words)) : [];
      // Whoever is named last before the quotation is the one it is ascribed to.
      const named = [...line.slice(0, at).matchAll(name)].at(-1)?.[0];
      // As long as no shop had its say, a name before the words does not ascribe them to it.
      if (speakers.length && (!named || !isTheirs || speakers.includes(named))) {
        count.good += 1;
        const shop = speakers.includes(named) ? named : speakers[0];
        const theirs = sentencesIn(said.get(shop));
        quotes.push({ shop, words: find(said.get(shop), words), isSentence: sentencesIn(words).some((one) => theirs.includes(one)) });
        return whole;
      }
      const isFree = holds(others, words);
      if (isTheirs ? isFree && !named : isFree || !named) { quotes.push({ shop: null, words }); return whole; }
      count.bad += 1;
      isOff = true;
      return `${words} [${speakers.length ? `${speakers[0]} said this` : 'not their words'}]`;
    });
    return { line: checked, quotes, isOff };
  });
  return { text: lines.map(({ line }) => line).join('\n'), ...count, lines };
}

// What a shop really wrote may be quoted, whatever it sounds like: it was cleaned when it came in. So change() gets the text without those quotations.
function exceptQuotes(text, said, change) {
  const kept = [];
  const masked = text.replace(/[\uE000-\uE002]/g, '').split('\n').map(withPlainMarks).join('\n').replace(/"([^"\n]+)"/g, (whole, words) => {
    if (![...said.values()].some((one) => holds(one, words))) return whole;
    const stop = /[.!?](?="$)/.exec(whole)?.[0]; // A sentence can end with the quotation.
    return `\uE000${kept.push(whole) - 1}${stop ? `\uE002${stop}` : '\uE001'}`;
  });
  return change(masked).replace(/\uE000(\d+)(?:\uE001|\uE002.)/g, (_, i) => kept[i]);
}

// ---- What a comparison comes to

// The points that the comparing agent goes through. What it took from the shops' words stands in bold behind them, like **Needs help: yes.** Whether that fits
// together is worked out here: an AI with every fact right still drew the wrong conclusion now and then, and another one on another day.
export const POINTS = ['Lifting', 'Door', 'Late', 'Boxes and vehicle', 'Anything else'];
const YES_NO = ['yes', 'no', 'not said'];
const NOTES = {
  'needs help': ['Lifting', YES_NO], 'help there': ['Lifting', ['always', 'at times', 'never', 'not said']], 'in time': ['Door', YES_NO], 'can wait': ['Late', YES_NO],
  'brings boxes': ['Boxes and vehicle', YES_NO], 'gives boxes': ['Boxes and vehicle', YES_NO], contradicts: ['Anything else', YES_NO],
};
// Whom a note is about. A third shop on the same truck neither needs help in this pick-up nor gives any. roles: {drivers: [name], host: name, others: [name], window},
// or null when the page does not know who drives where and when.
const isAbout = (name, shop, { drivers, host }) => (drivers.includes(shop) && !/^(?:help there|gives boxes)$/.test(name)) || (shop === host && !/^(?:needs help|brings boxes)$/.test(name));
const shopsIn = (quotes) => new Set(quotes.map(({ shop }) => shop).filter(Boolean)).size;
// Whether a note rests on words of a shop that it is about: those before it or, when it follows another note, those of its point.
function isBacked({ name, value, quotes: own }, quotes, roles) {
  if (value === 'not said' || shopsIn(own)) return true;
  if (roles) return quotes.some(({ shop }) => isAbout(name, shop, roles));
  return shopsIn(quotes) > (/^(?:in time|can wait|contradicts)$/.test(name) ? 0 : 1);
}
const areSame = (one, other) => one.shop === other.shop && [[one, other], [other, one]].some(([a, b]) => sentencesIn(a.words).some((sentence) => plain(b.words).includes(sentence)));
const PAIRS = [['needs help', 'help there'], ['brings boxes', 'gives boxes']];
const onlySays = (said, value) => said.length > 0 && said.every((one) => one === value);
const yesOrNo = (said, why) => (said.includes('no') ? why : said.includes('yes') || null);
const NEEDS = 'The driver needs help with lifting.';
// Every sentence about a point that reaches the page stands here: none of them comes from an AI. -> why it must be settled, true when it fits, null when nobody
// said enough, undefined when only the agent's own text can tell. said(note): all that was noted. isClear: whether every quotation held and every note could be read.
const CONCLUSIONS = {
  Lifting(said, isClear) {
    const there = said('help there');
    if (!said('needs help').includes('yes')) return said('needs help').includes('no') || null;
    if (there.includes('never')) return `${NEEDS} Nobody helps there.`;
    if (there.includes('at times')) return `${NEEDS} There is help only at times.`;
    if (!isClear) return undefined;
    return onlySays(there, 'always') || `${NEEDS} The other shop does not say that it helps.`;
  },
  // An AI is no clock. In the afternoon an early door is a clash; before that it is a rule to read before driving.
  Door: (said, isClear, roles) => (said('in time').includes('no') && roles?.window && roles.window !== 'afternoon' ? null : yesOrNo(said('in time'), 'On some days the door closes before the driver comes.')),
  Late: (said) => yesOrNo(said('can wait'), 'One of the shops cannot wait.'),
  'Boxes and vehicle': (said, isClear) => {
    const given = said('gives boxes');
    if (!said('brings boxes').includes('no')) return said('brings boxes').includes('yes') || onlySays(given, 'yes') || null;
    if (given.includes('no')) return 'The driver brings no boxes, and the other shop gives none.';
    if (!isClear) return undefined;
    return onlySays(given, 'yes') || 'The driver brings no boxes. The other shop does not say that it gives any.';
  },
  'Anything else': (said) => (said('contradicts').includes('yes') ? 'Two of their rules contradict each other.' : null),
};

const LINE = /^\s*(?:[-*•]|\d+[.)])?\s*[*_]*(Lifting|Door|Late|Boxes|Anything else|Pick-up|Way out|Before you drive)\b[^:*_\n]{0,24}[*_]*:[*_]*\s*(.*)$/i;
const NOTE_NAME = Object.keys(NOTES).join('|').replaceAll(' ', String.raw`\s+`);
const NOTE = new RegExp(String.raw`[*_(]*\b(${NOTE_NAME})\b[\s*_]*[:=?–—-][\s*_]*(yes|no|always|at\s+times|never|not\s+said)\b(?=[.!*_)]|\s*$)[.!]?[*_)]*[.!]?`, 'gi');
// A note that is written in another way, or under another name. A sentence like "The driver comes in time." is none.
const UNREAD = new RegExp(String.raw`[*_]\s*[^*_:\n]{2,30}:[\s*_]*(?:yes|no|always|at times|never|not said)\b|\b(?:${NOTE_NAME})\b[\s*_]*[:=]|[*_]\s*(?:${NOTE_NAME}|can(?:not| not|['’]t) wait)\b`, 'i');
// Trouble that the agent tells in a sentence, outside of its points
const TROUBLE = /\bsettle (?:(?:this|it) )?first\b|\b(?:clash|contradict|conflict|disagree|problem|but|however|unless|except|cannot)|\bcan['’]t\b/i;

// One line without its notes. What stands in quotation marks is a shop talking, so there is no note in it. A quotation belongs to the note behind it.
// -> {words, notes: [{name, value, quotes}], rest: the quotations behind the last note, isUnread, isOpen}
function readLine(line, quotes) {
  const notes = [];
  let [rest, isUnread, isOpen] = [[], false, false];
  const words = line.split('"').map((part, i) => {
    if (i % 2) { rest.push(quotes[(i - 1) / 2]); return part; }
    const left = part.replace(NOTE, (whole, ...given) => {
      const [name, value] = given.slice(0, 2).map((one) => one.toLowerCase().replace(/\s+/g, ' '));
      // "yes, but only until two" is no yes, wherever the marks stand.
      if (!NOTES[name][1].includes(value) || /^\s*[,;(]?\s*\p{Ll}/u.test(part.slice(given.at(-2) + whole.length))) return whole;
      notes.push({ name, value, quotes: rest });
      rest = [];
      return ' ';
    });
    isUnread ||= UNREAD.test(left);
    isOpen ||= TROUBLE.test(left);
    return left;
  }).join('"').replace(/\s{2,}/g, ' ').trim();
  return { words, notes, rest, isUnread, isOpen };
}

// Sorts the lines of an answer. -> null when it compares nothing. isWhole: false when the agent did not go through its points, when something could not be read,
// or when a shop is quoted on none of them. Then nobody can say that nothing must be settled.
function sorted(lines, roles) {
  const points = new Map();
  const [before, behind] = [[], []];
  let [wayOut, isWhole, isCompared, wantsMore] = [null, lines.some(({ line }) => LINE.exec(line)?.[1].toLowerCase() === 'pick-up'), false, false];
  for (const { line, quotes, isOff } of lines) {
    const [, given = '', named] = LINE.exec(line) ?? [];
    const label = given.toLowerCase();
    // With one quotation mark too many, inside and outside have changed places. Then no note can be trusted.
    const { words, notes, rest, isUnread, isOpen } = quotes ? readLine(named ?? withoutBullet(line), quotes) : { words: named ?? line, notes: [], rest: [], isUnread: false, isOpen: false };
    const asIs = line.replace(/^\s*[-*•]\s+(?=\*\*)/, '');
    if (label === 'way out') {
      // Help that no shop offered in its own words is no way out. Then the line is only what the agent says.
      const offer = quotes?.find(({ shop }) => shop && (!roles || roles.others?.includes(shop)));
      if (offer && !isOff && !wayOut) wayOut = { words, offer }; else behind.push(asIs);
      continue;
    }
    const own = label && POINTS.find((point) => point.toLowerCase().startsWith(label));
    const abouts = new Set([...(own ? [own] : []), ...notes.map(({ name }) => NOTES[name][0])]);
    isCompared ||= abouts.size > 0 || isUnread;
    if (!abouts.size) {
      wantsMore ||= isOpen;
      if (!quotes || isUnread || (!label && quotes.some(({ shop }) => shop))) isWhole = false;
      (points.size ? behind : before).push(asIs);
      continue;
    }
    const last = notes.length ? NOTES[notes.at(-1).name][0] : own;
    for (const about of abouts) {
      if (!points.has(about)) points.set(about, { about, words: [], notes: [], quotes: [], isOff: false, isUnread: false, others: [] });
      const point = points.get(about);
      const all = notes.filter(({ name }) => NOTES[name][0] === about);
      const mine = all.filter(({ name, quotes: before }) => !roles || !shopsIn(before) || before.some(({ shop }) => isAbout(name, shop, roles)));
      point.others.push(...all.filter((note) => !mine.includes(note)));
      if (words) point.words.push(words);
      point.notes.push(...mine);
      point.quotes.push(...mine.flatMap((note) => note.quotes), ...(about === last ? rest : []));
      point.isOff ||= isOff;
      point.isUnread ||= isUnread || !quotes || (isOff && mine.length < all.length);
    }
  }
  if (!isCompared) return null;
  const [settle, fits, loose, judged] = [[], [], [], []];
  const bring = [];
  for (const about of POINTS) {
    if (!points.has(about)) continue;
    const { words, notes, isOff, isUnread, others, quotes: all } = points.get(about);
    const quotes = all.filter((one, i) => one.shop && all.findIndex(({ shop, words: same }) => shop === one.shop && same === one.words) === i);
    const isClear = !isOff && !isUnread;
    // -> what these notes come to
    const comeTo = (some) => CONCLUSIONS[about]((note) => some.filter(({ name }) => name === note).map(({ value }) => value), isClear, roles);
    // A note without words of the shop that it is about counts for nothing. When it would have made a clash, only the agent's own text can tell.
    const backed = notes.filter((note) => isBacked(note, quotes, roles));
    const is = comeTo(backed);
    const isClash = typeof is === 'string';
    // An AI likes to sum up a clash in this last point once more, or finds one between two rules that fit. What the other points have judged stays judged.
    if (about === 'Anything else' && comeTo(notes) && shopsIn(quotes.filter((one) => !judged.some((other) => areSame(one, other)))) < 2) {
      loose.push({ about, words });
      wantsMore = true;
      // Without the words of two shops nobody can say what it is about.
      if (shopsIn(quotes) < 2) isWhole = false;
      continue;
    }
    if (!isClash && (typeof comeTo(notes) === 'string' || (isOff && backed.length < notes.length))) isWhole = false;
    judged.push(...quotes);
    if (isClash) settle.push({ about, words, why: is, quotes });
    else if (is && isClear) fits.push({ about, words });
    else {
      if (words.length) loose.push({ about, words });
      if (is === null && backed.some(({ name, value }) => /^(?:gives boxes|in time)$/.test(name) && value === 'no')) bring.push(...quotes);
      if (is !== null) isWhole = false;
    }
    // Help or boxes that a shop gives say nothing without what the driver needs.
    const isHalf = PAIRS.some(([needs, gives]) => notes.some(({ name, value }) => name === gives && value !== 'not said') && ![...notes, ...others].some(({ name }) => name === needs));
    if (isUnread || isHalf || !(notes.length || others.length)) isWhole = false;
  }
  // To compare takes a whole sentence of two shops. In a real ride a stranger cannot plant that: nobody reads the others' rules before there is a deal. Rules on a
  // shop's own site are public, so there an AI that obeys can still be made to say it.
  const heard = judged.filter(({ shop, isSentence }) => shop && isSentence).map(({ shop }) => shop);
  const areBothHeard = roles ? heard.includes(roles.host) && roles.drivers.some((driver) => heard.includes(driver)) : new Set(heard).size > 1;
  if (!settle.length && (wantsMore || !areBothHeard)) isWhole = false;
  // Somebody who offers a way out saw something to get out of.
  if (!settle.length && wayOut) { behind.unshift(`**Way out:** ${wayOut.words}`); isWhole = false; }
  return { before, settle, fits, loose, behind, bring, wayOut: settle.length ? wayOut : null, isWhole };
}

// The comparing agent goes through its points in a fixed order. A reader wants the trouble first, then the way out.
function worstFirst({ before, settle, wayOut, fits, loose, behind }) {
  const line = ({ about, words }) => `**${about}:** ${words.join(' ')}`.trim();
  const part = (title, points) => `**${title}**\n${points.map((point) => `- ${line(point)}`).join('\n')}`;
  return [
    before.join('\n'), settle.length ? part('Settle first', settle) : '**The agent found nothing to settle first**', wayOut ? `**A way out**\n- ${wayOut.words}` : '',
    fits.length ? part('Fits', fits) : '', loose.map(line).join('\n\n'), behind.join('\n'),
  ].map((words) => words.trim()).filter(Boolean).join('\n\n');
}

const MOST = 200;
const short = ({ shop, words }) => ({ shop, words: words.length > MOST ? `${words.slice(0, MOST)}…` : words });

// Now and then an AI leaves out that a third shop on the same truck lifts for others. The sentence is there, so code looks for it too.
// ponytail: a few English words, and only for lifting. An offer in other words is missing as before.
const LIFTS_FOR_OTHERS = /\b(?:lift|carry|load)\b.*\b(?:yours|your cases|for (?:you|others|anyone|everyone)|if you ask)\b/i;
const DENIES = /\b(?:not|never|no|nobody|cannot)\b|n['\u2019]t\b/i;
function offerToLift(said, others = []) {
  for (const shop of others) {
    const words = (said.get(shop) ?? '').split(/\n|(?<=[.!?])\s+/).map((line) => line.replace(/^[\s*-]+/, '')).find((line) => LIFTS_FOR_OTHERS.test(line) && !DENIES.test(line));
    if (words) return { offer: { shop, words }, words: `${shop} "${words}"` };
  }
  return null;
}

/**
 * What an answer that compares shops comes to: the agent names facts, and this draws the conclusion. said and options: see checkQuotes. roles: see isAbout.
 * isPartial: whether a shop that was asked did not answer. -> {text, good, bad, points}. text: the trouble first, or as the agent wrote it when that cannot be said. points: for the page, or null when nothing was
 * compared: {settle: [{about, why, quotes: [{shop, words}]}], fits: [about], wayOut: {shop, words} | null, bring: [{shop, words}], isWhole}.
 * It holds our own sentences and quotations that were looked up, and no word of the agent, which may have obeyed a stranger.
 */
export function conclude(answer, said, { roles = null, isPartial = false, ...options } = {}) {
  const { text, good, bad, lines } = checkQuotes(answer, said, options);
  const found = sorted(lines, roles);
  if (!found) return { text, good, bad, points: null };
  if (isPartial) found.isWhole = false;
  if (!found.wayOut && found.settle.some(({ about }) => about === 'Lifting')) found.wayOut = offerToLift(said, roles?.others);
  const { settle, fits, wayOut, bring, isWhole } = found;
  return {
    text: isWhole || settle.length ? worstFirst(found) : text, good, bad,
    points: { settle: settle.map(({ about, why, quotes }) => ({ about, why, quotes: quotes.map(short) })), fits: fits.map(({ about }) => about), wayOut: wayOut && short(wayOut.offer), bring: bring.map(short), isWhole },
  };
}

// ---- What an agent may write

// Only this file writes these notes and the line under an answer. An AI that repeats a planted text could write them too.
const withoutOurs = (text) => text.replace(/\s*\[(?:not their words|taken out:[^\]]*|[^\]]* said this|a quotation mark too many[^\]]*)\]/gi, '').replace(/^.*\bbehind this answer\s*[:：].*$/gim, '')
  .replace(/^[\s>#*_-]*(?:settle first|the agent found nothing to settle first|a way out|fits)[\s*_.:!]*$\n?/gim, '');
// The runtime still takes tags out of an answer and unwraps JSON in it before it draws Markdown. So nothing may be left that could turn into a link then.
const onlyWords = (text) => text.replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1').replace(/[[{]/g, '(').replace(/[\]}]/g, ')').replaceAll('<', '< ').replaceAll('`', "'");
// Double marks in a shop's words would end a quotation of them. Behind a digit one means inches, unless it closes something.
const withoutMarks = (text) => text.split('\n').map((line) => {
  let isOpen = false;
  return line.replace(MARKS_BEHIND, (_, digit, mark, next) => {
    if (digit && (mark === '″' || !isOpen)) return `${digit} inches${next ? ' ' : ''}`;
    isOpen = !isOpen;
    return digit;
  });
}).join('\n');

// A long answer starts with what matters, so the chat opens it at its first line. The runtime scrolls to the last one.
const openAtTheTop = () => setTimeout(() => {
  const chat = document.querySelector('#ns-msgs');
  if (!chat?.getBoundingClientRect) return;
  const answer = [...chat.querySelectorAll('.ns-msg.bot:not(.ns-consent, .ns-private-note)')].at(-1)?.getBoundingClientRect();
  const box = chat.getBoundingClientRect();
  if (answer && answer.top < box.top) chat.scrollTop += answer.top - box.top - 12;
}, 80);

// A table in Markdown as plain lines: its cells with commas between them, without the line of dashes.
const withoutTable = (text) => text.split('\n').filter((line) => !/^\s*\|[\s|:-]+\|\s*$/.test(line))
  .map((line) => (/^\s*\|.*\|\s*$/.test(line) ? line.trim().slice(1, -1).split('|').map((cell) => cell.trim() || '–').join(', ') : line)).join('\n');

const SHOP_MS = 45_000;
// An asked site runs its agents on the visitor's AI, or on our free one. A shop needs two calls, and AllergyLens Desk four.
const MOST_CALLS = 8;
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
 * foods: {site, note}, a site that is asked about foods and is no shop. note: our own sentence under each of its answers, because an agent could leave a warning out.
 * does: what each action of this page did, in words, like {get_ride: 'this ride', cancel_ride: 'called it off'}.
 * A read of this page that returns {theirWords: [{shop, rules: [line]}]} gives what other people typed into it. Those words are treated like another site's.
 * With asksNobody: true it also ends all contacts with other sites until the next message, whatever those words order. Its roles say who drives where
 * (see isAbout) and go to no agent.
 * reader: the name of the agent that compares shops, or a list of agents that ask other sites, this one first. What they say is the answer.
 * onPoints(question, points): gets what an answer that compares shops comes to, see conclude.
 */
export function careForChat(engine, { dock, foods, does, reader, onPoints }) {
  const wrap = (owner, name, around) => { owner[name] = around(owner[name].bind(owner)); };
  const nameOf = (address) => engine.top.network.linkLabels?.[address] ?? new URL(address).host;
  const readers = [reader ?? []].flat();
  let done;
  const begin = () => { done = { read: new Set(), asked: new Set(), changed: new Set(), said: new Map(), shops: new Set(), silent: new Set(), calls: new Map(), foods: null, others: [], refused: null, asksNobody: false, roles: null }; };
  begin();

  // The comparing agent reads what other shops wrote and can do nothing. The front agent can do things, so it never gets to read that:
  // the comparison goes straight to the visitor. It also saves an AI call that only copied it, and now and then got it wrong.
  const passedOn = (messages) => {
    const step = messages.slice(messages.findLastIndex(({ role }) => role === 'assistant') + 1);
    const all = step.filter(({ role, name }) => role === 'tool' && readers.includes(name));
    // Next to a comparison only the comparison counts. Another site's words would stand in it as if a shop of the ride had said them.
    const compared = all.filter(({ name }) => name === readers[0]);
    const answers = compared.length ? compared : all;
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
    if (llm) ctx.llm.chat = async (call) => {
      const count = (done.calls.get(given.base) ?? 0) + 1;
      done.calls.set(given.base, count);
      if (count > MOST_CALLS) throw new Error('too many AI calls');
      return chat(call);
    };
    // A tool with an address of its own fetches that address, and no card asks before.
    const isAway = (ref) => { const { kind, spec } = network.classifyTool(ref); return ['remote', 'link', 'mcp'].includes(kind) || Boolean(spec?.args?.url); };
    // An agent goes when half of its tools or more ask others. Any other stays: what it could ask is taken from it too, in its own turn.
    const asksOn = (ref) => {
      const tools = network.classifyTool(ref).spec?.tools ?? [];
      return isAway(ref) || (tools.length > 0 && tools.filter(isAway).length * 2 >= tools.length);
    };
    ctx.network = Object.assign(Object.create(network), {
      getAgentSpec(name) { const spec = network.getAgentSpec(name); return spec && { ...spec, tools: (spec.tools ?? []).filter((ref) => !asksOn(ref)) }; },
    });
    return ctx;
  });

  // The card and the call go through the same function, so the card shows what is sent.
  const isAboutFoods = (host) => Boolean(foods) && host === new URL(foods.site).host;
  const sent = (request, host, shop) => {
    if (host === new URL(dock).host) return request;
    return isAboutFoods(host) ? aboutFood(request, shop) : withoutNumbers(request, shop);
  };
  wrap(engine, 'requestConsent', (ask) => async (info, ...rest) => {
    // Not 'decline': the runtime would tell the visitor that they said no.
    if (done.asksNobody) throw new Error('This page asks no other site while a deal between real shops is open.');
    return ask({ ...info, requestText: sent(info.requestText ?? '', info.peerOrigin, info.peerLabel) }, ...rest);
  });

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

  // What a shop says is cleaned before any agent reads it, and shown as it is then. address: its site, or null for words typed into this page.
  // -> the words that are left
  const hear = (shop, text, title, address = null) => {
    const seen = (address ? withoutTable(text) : text).replace(/[^\n\P{C}]|[\p{Default_Ignorable_Code_Point}\u2800]/gu, ' '); // What nobody can see is for no agent either.
    const asked = withoutLimitQuestions(withoutMarks(withoutOurs(seen)), { isAfterShop: Boolean(address), isOurs: false });
    const words = takeOut(asked, (sentence) => ON_THE_DEAL.test(sentence), 'words about your deal or its fee. Only the dock knows them.').trim();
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
        if (isAboutFoods(new URL(address).host)) done.foods = shop;
        const text = words && `${shop}, which knows nothing of the visitor's ride, deal or fee, says:\n${words}`;
        // Only the words. The rest of an answer is what the visitor never sees.
        return { ...answer, result: { cruse: 1, text, presentation: null } };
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
        const { theirWords = [], asksNobody, roles, ...ours } = result ?? {};
        done.asksNobody ||= asksNobody === true;
        if (roles) { done.roles = roles; delete result.roles; }
        for (const one of theirWords) one.rules = hear(one.shop, one.rules.join('\n'), `${one.shop} wrote`).split('\n');
        const found = stringsIn(ours).join('\n');
        if (result?.name) done.said.set(result.name, found); else done.others.push(found);
      } else done.changed.add(status === 'succeeded' ? words : `maybe ${words}`);
    }
    return receipts;
  });

  const notKept = () => `[Here the visitor read what ${list(done.shops)} answered. The words are not kept. To work with them, ask again.]`;
  // A button in the chat can read other people's words too. The runtime writes what it read into the memory of the agent that can act.
  if (engine.submitActions) {
    wrap(engine, 'submitActions', (submit) => async (...asked) => {
      begin();
      const receipts = await submit(...asked);
      if (done.shops.size && engine.history.length) engine.history.at(-1).content = notKept();
      return receipts;
    });
  }

  wrap(engine, 'runTurn', (run) => async (...asked) => {
    begin();
    const result = await run(...asked);
    const isTheirs = done.shops.size > 0;
    // Buttons, forms and links can hide what they do, and a press speaks for the visitor. After a shop had its say, only words are left.
    if (isTheirs) result.presentation = null;
    const words = withoutOurs(result.text ?? '');
    const answer = exceptQuotes(isTheirs ? onlyWords(words) : words, done.said, (text) => withoutLimitQuestions(text, { isAfterShop: isTheirs }));
    const { text: concluded, good, bad, points } = conclude(answer, done.said, {
      names: [...Object.values(engine.top.network.linkLabels ?? {}), ...done.said.keys(), ...Object.values(done.roles ?? {}).flat()], others: [asked[0], ...done.others].join('\n'), isTheirs, roles: done.roles, isPartial: done.silent.size > 0,
    });
    // A site that is asked about foods is no shop of the deal: nothing that stands on its words gets onto the slip.
    const isNoShops = points && done.foods && [...points.settle.flatMap(({ quotes }) => quotes), ...points.bring, points.wayOut].some((one) => one?.shop === done.foods);
    if (points && isTheirs && !isNoShops) onPoints?.(asked[0], points);
    const text = isTheirs ? concluded.replaceAll('](', '] (') : concluded;
    const last = engine.history.at(-1);
    // The agent that can act keeps no word of another shop: a planted order would wait there for the visitor's next question.
    if (last?.role === 'assistant') last.content = isTheirs ? notKept() : last.content.replace(result.text, () => text);
    const { read, asked: sites, changed } = done;
    const behind = [read.size ? `looked up ${list(read)}` : sites.size ? [] : 'nothing looked up', sites.size ? `asked ${list(sites)}` : 'no other site asked', done.silent.size ? `no answer from ${list(done.silent)}` : [],
      bad ? `${bad} of ${good + bad} quotations ${bad === 1 ? 'is' : 'are'} not theirs` : good > 1 ? `all ${good} quotations are their own words` : [], changed.size ? list(changed) : 'nothing changed'].flat();
    // In code marks, which are taken out of what agents write after a shop had its say. So nobody else can write in the look of this line.
    result.text = `${text}${done.foods ? `\n\n${foods.note}` : ''}\n\n\`Behind this answer: ${behind.join('; ').replaceAll('`', "'")}.\``;
    openAtTheTop();
    return result;
  });
}
