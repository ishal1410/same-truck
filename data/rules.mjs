// Which rows of the government list count as an independent grocery. In words: see README.md.
// The list has no "independent" field, so this reads names. It will be wrong for some stores.

export const TYPES = ['Grocery Store', 'Supermarket', 'Super Store', 'Other'];
const MANY = 10;

const word = (list) => `\\b(${list.join('|')})\\b`;

// 1. Named chains. These words mark a chain wherever they stand in the name.
const CHAIN = new RegExp(word([
  'dollar\\w*', 'family dollar', 'wal-?mart', 'aldi', 'lidl', 'costco', "sam'?s club", 'walgreens?', 'wagreens', 'walgreesn', 'cvs\\w*', 'cv pharmacy', 'duane reade', 'rite aid',
  'discount drug mart', 'ocean state job lot', 'united dairy farmers', 'papa murphys', 'alaska commercial', 'gordon food service', '7-? ?eleven', "casey'?s", 'kwik', 'quik', 'circle k', 'cenex', 'ampride',
  'kroger', 'king soopers', 'fred meyer', 'harris teeter', 'albertsons?', 'safeway', 'whole foods', "trader joe'?s", 'sprouts farmers', 'natural grocers', 'vitamin cottage', 'publix', 'food lion',
  'giant eagle', 'hannaford', 'hy-?vee', 'fareway', 'meijer', 'wegmans', 'winn-? ?dixie', 'save-? ?a-? ?lot', 'winco', 'stater bros', 'food ?maxx', 'shop ?rite', 'houchens', 'brookshires?', "brookshire'?s",
]), 'i');
// These are ordinary words elsewhere ("Basin City Market"), so they count only at the start of the name.
const CHAIN_FIRST = new RegExp(`^(the )?${word([
  'target', "b ?j'?s", "braum'?s", 'kinney drugs?', 'bi-? ?mart', 'smart (and|&) final', 'cost u less', "love'?s", 'pilot', 'marathon(?= #?\\d|$)', 'shell(?= #?\\d|$)', 'twice daily', 'sudden service', 'little general', 'quickeroo',
  'ralphs', "dillon'?s?", "fry'?s", "smith'?s food (and|&) drug", 'qfc', 'city market', "mariano'?s", "pick ?['&n]+ ?save", 'metro market', "food ?4 ?less", 'foods ?co', 'ruler', 'jay c', "baker'?s supermarket",
  'vons', 'pavilions', 'jewel', 'acme', "shaw'?s", 'star market', 'tom thumb', 'randalls', 'carrs', 'haggen', 'united supermarkets?', 'market street', 'fresh market', 'fresh thyme', 'giant food', 'giant \\d+',
  'stop ?(and|&|n) ?shop', 'martins? food', 'super giant', 'h-?e-?b', 'weis', 'tops', 'ingles', 'grocery outlet', "raley'?s", 'bel air', 'nob hill', 'nugget', 'save mart', 'superior grocers', 'el super',
  'cardenas', 'vallarta', 'northgate', 'fiesta mart', 'el rancho', 'la michoacana meat', "bashas'?", "aj'?s fine foods", 'food city', 'harps', "schnuck'?s", "dierberg'?s", 'market basket', 'price chopper', 'market by price chopper',
  'big y', 'super ?(1|one) foods', 'spring market', "rouse'?s", "lowe'?s", 'pay and save', 'food giant', 'food depot', 'cash ?saver', "marc'?s", "heinen'?s", "buehler'?s", 'cub foods', 'lunds', "coborn'?s", 'cash wise', 'festival foods',
  "woodman'?s", 'family fare', "redner'?s", "sedano'?s", 'presidente', 'fresco y mas', 'homeland', "reasor'?s", "ridley'?s", "yoke'?s", "rosauer'?s", "grant'?s supermarket", 'roche bros', "gelson'?s",
  'bristol farms', "cosentino'?s", 'price cutter', 'king kullen', "gristede'?s", 'key food', 'h mart', '99 ranch', 'ranch market', 'patel brothers', 'seafood city', 'earth fare', "mom'?s organic", "mac'?s fresh market",
  'prime ?time', 'grocery services', "carlie c'?s", 'price less', 'food bazaar',
])}|^lucky( supermarkets?)?( #?\\d+)?$`, 'i');

// 2. The same name on 10 or more rows is a chain too, unless it is a banner that separately owned stores
// share, or a plain everyday name.
const SHARED = /^(piggly wiggly.*|.*\biga|foodland|foods|super ?valu|thriftway|shur ?fine|red and white|(supermarket|super)?|((asian|asia|oriental|international|india|indian|apna|saigon|village|corner|country|family|farmers|food|main street|hometown|holiday|brothers|harvest|ideal|la mexicana|la favorita|la hacienda|halal|latino|mini|fresh|super|community) )?(market|markets|mart|bazaar|bazar|foods?|grocery|supermarket)|la mexicana|la guadalupana)$/;

export function chainKey(name) {
  return name.toLowerCase().replace(/&/g, ' and ').replace(/['’`.]/g, '')
    .replace(/#?\b[a-z]?-?\d+\w*/g, ' ').replace(/\b(inc|llc|corp|corporation|co|ltd|lp|dba|the)\b/g, ' ')
    .replace(/[^a-z]+/g, ' ').trim();
}

export function repeatedNames(rows) {
  const seen = new Map();
  for (const { Store_Name: name } of rows) if (name) seen.set(chainKey(name), (seen.get(chainKey(name)) ?? 0) + 1);
  return new Set([...seen].filter(([key, n]) => n >= MANY && !SHARED.test(key)).map(([key]) => key));
}

// 3. Not a general grocery: one kind of food, baby-formula shops, fuel, drugs, drink, meals.
const NARROW_MARKET = /\b(meats?|carne|farm|farmers?|produce|seafood|fish|poultry|liquor|beer|wine|health|butcher) (market|mkt|mart|store|shop|super ?store)s?\b/gi;
const NARROW = /\b(pharm\w*|drugs?|liquors?|wines?|beer|spirits|tobacco|vape|smoke\w*|gas|fuel|oil|petro\w*|travel|truck|convenience|c-?store|deli\w*|pizza\w*|restaurant|cafe|coffee|grill|bbq|barbeque|kitchen|bakery|bakeshop|panaderia|tortill\w*|donuts?|candy|sweets|ice cream|dairy|creamery|cheese|meats?|beef|carnicer\w*|butcher\w*|sausage|jerky|locker|processing|poultry|seafoods?|fish|farms?|farmers?|orchards?|produce|nutrition\w*|nutricare|baby|babys|wic|infant|mothers|vitamin\w*|health|herbs?|hospital|college|university|school|church|commissary)\b/i;
const GROCERY = /\b(grocer\w*|foods?|super\w*|market\w*|mkt|mercantile|merc|mercado|iga|valu|thrift\w*|piggly|general store|country store|trading|co-?op|hometown|shur ?fine|bazaar)\b/i;

/** row: {Store_Name, Store_Type} from the government service. repeated: from repeatedNames(all rows). */
export function isIndependentGrocery({ Store_Name: name, Store_Type: type }, repeated) {
  if (typeof name !== 'string' || !TYPES.includes(type)) return false;
  const plain = name.replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  if (CHAIN.test(plain) || CHAIN_FIRST.test(plain) || repeated.has(chainKey(plain))) return false;
  const rest = plain.replace(NARROW_MARKET, '$1');
  // "Other" is mostly dollar and drug stores, so there the name itself must say grocery.
  return type === 'Other' || NARROW.test(rest) ? GROCERY.test(rest) : true;
}
