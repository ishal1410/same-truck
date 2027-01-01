# Same Truck: specification

One sentence: a shop too small for the grocery truck adds its order to a neighbor's.
Contest: Open Agentic Web Challenge (Cognizant).
The official build kit is `skills/agentify-website/` in https://github.com/cognizant-ai-labs/agentic-web (read its SKILL.md and
references before touching an agent site). Its `runtime/` is copied unchanged into `vendor/`.
Version 3, December 28, 2026. What changed since version 1, and why: `docs/DECISIONS.md`.
Pages, agents and what the sites share: `docs/PAGES.md`.

## 1. Sites (each on its own address)

| Folder | Site | Role |
|---|---|---|
| `sites/dock` | Same Truck (the dock). The URL we submit. | Neutral page and server. Town finder, sealed limits, deal rules, wholesaler letter, evidence page, dock agents. |
| `sites/shops/plum` | Plum Hollow Grocery (sample, small shop) | Too small for the truck. Its agent asks neighbors, then the dock. |
| `sites/shops/tansy` | Tansy Corner Store (sample, small shop) | A second small shop that may share the same ride. |
| `sites/shops/bell` | Bell & Daughters Market (sample) | The truck stops here. |
| `sites/shops/cottonwood` | Cottonwood Foods (sample) | The truck stops here too, on another day. |
| `workers/ai` | Model proxy | Pays for visitors' model calls inside a free daily allowance. Never on the dock's address. |

The four shops come from one template (`kit/`) and one settings file each. Sample shops, their towns and
their numbers are invented and always labeled "sample". Real stores appear only as names on the real map,
never as participants.

`sites.config.json` holds the addresses for `local` and `live` and the model name
`@cf/google/gemma-4-26b-a4b-it`. The build writes them into manifests, networks, `_headers` and the proxy's
`ALLOWED_ORIGINS`. No built live file may contain `localhost` or `127.0.0.1`.

## 2. Words used on the page

American spelling in everything a visitor sees (neighbor, labeled, canceled).
"Rider" and "host" are code words only. On the page say "small shop" and "the shop where the truck stops"
(label: "The truck stops here"). Ride = one standing weekly deal. Seal = send private limits to the dock.
Dock = the neutral site. Shelf goods only in this version. Never handle, ask for or show shelf prices.
The dock's program reads limits when they are sealed and when the deal is worked out; in between it stores them locked
with a key that only the shops' links hold. Say it that way; never say that nobody can read them.

## 3. Deal rules: `engine/deal.mjs` (pure ES module; no imports, no I/O, no Date, no Math.random)

Money is integer cents. Days are `mon tue wed thu fri sat`. Windows are `morning midday afternoon`.
Browser and server use the same file.

```js
export const FEE_STEPS            // public list of handling fees per case, in cents: 50,75,100,...,500
export const DRIVE_CENTS_PER_MILE // public constant, 76.5: the IRS business rate for 2027
export const RULES                // the number of these rules; add 1 with every change that could end a ride another way
export const MOST                 // {hosts:2, riders:4, truckDays:3}: the largest ride, 5,130 deals on its list
// ride (all public):
// { id, seed, hosts:[{id,name,town,truckDays:[day]}], riders:[{id,name,town}], miles:{[riderId]:{[hostId]:number}} }
// rider limits: { cases:int 1..400, orderCents:int, maxCostCents:int, days:[day], windows:[window], maxMiles:int }
// host limits:  { roomCases:int, minFeeCents:int, maxBillCents:int, days:[day], windows:[window] }
export function checkLimits(role, limits) // -> {ok:true, limits} (cleaned) or {ok:false, field, reason}
export function listOffers(ride)          // -> [{host, riders:[ids sorted], day, window, feeCents}] in the drawn order
export function driveCents(miles)         // -> the weekly drive there and back, in whole cents
export function accepts(ride, sealed, offer) // -> true when the host and every rider in the offer accept
export function findDeals(ride, sealed)   // -> {deals:[{offer, position}], lasts, without:{[partyId]: reason}}
export function ownLimits(ride, partyId, limits) // -> null, or the reason why no listed deal can ever fit these limits
export function termsFor(ride, sealed, offer, partyId) // -> that party's terms
// reason: {why:'limits', own:true|false, need:'any'|'all', kinds:[kind]} or {why:'other-deal'}
```

Rules, in the words the page uses:
1. The dock writes the full list of possible deals from public facts only: which shop where the truck stops,
   which small shops, which day, which window, which fee. Days are only that shop's published truck days.
2. Deals that carry more small shops come first. Inside each group the order is drawn at random, once, before
   any limits are sealed. The dock shows a fingerprint of the ordered list before anyone seals, and the draw
   itself afterwards. All 128 bits of the seed count: two seeds that differ anywhere give unrelated orders.
3. Everyone answers yes or no to each deal by their sealed limits. A small shop says yes when the day, window
   and distance are inside its limits and the whole cost per case, fee plus its own drive, is at most its top
   cost: `feeCents x cases + drive <= maxCostCents x cases`, with drive = 2 x miles x 76.5 cents, in whole cents. The shop where
   the truck stops says yes when the fee, day and window fit, the cases fit its room, and the total order value
   is inside the bill it will carry.
4. The dock goes down the list. It takes each deal that everyone in it accepts, together with a deal that can run
   beside it (the other truck, other shops, also accepted by everyone in it) or alone when none can. The first
   combination that would last is made. "Would last" means: no deal on the list, accepted by everyone in it, would
   leave all of them strictly better off than they are in this combination. Better off: small shop = (its top cost
   - fee) x cases - drive; the shop where the truck stops = (fee - its lowest fee) x total cases; a shop without a
   deal = 0. No shop is ever in two deals.
5. If deals fit but no combination would last, the first deal on the list that everyone accepts is made, with the
   first that can run beside it, and `lasts` is false; the slip says so. So when any deal fits, a deal is made.
6. A shop left without a deal gets a reason, never a name or a number:
   - `other-deal`: a deal with this shop fits, but the shop where the truck stops went with another one.
   - `limits`: no deal with this shop fits. First its own limits are tried against the public facts alone, as if
     every other shop said yes to everything; if they already rule out every deal, only that is said (`own: true`).
     Otherwise all sealed limits count (`own: false`). `kinds` are among `cost`, `time`, `room`, `bill`,
     `distance`. `need: 'any'` when some deal has only one kind in its way: every such kind is named, and changing
     one of them is enough. `need: 'all'` when even the nearest deal has more: the kinds in the way of the deal with
     the fewest, the first such on the list.
     Reasons look only at deals that carry a single small shop. A second one can only add obstacles, so nothing is lost,
     and no small shop's reason can depend on another small shop's limits.
7. `termsFor`: a small shop gets the other shop, day, window, fee, its own cases, its own weekly fee and weekly
   drive, and the names (not numbers) of other small shops. The shop where the truck stops gets every small shop's
   cases and order value, because it must place the order. Nobody is ever told another shop's top cost, days,
   windows, farthest distance, room, lowest fee or bill.
8. The result never contains counts of deals that fit or would last: they say too much about sealed limits.

Never claim that the fee is fair, or that honest limits are always the best move. The fee comes with the first deal on a drawn list
that everyone in it accepts and that would last.

What every deal says, shown before anyone says yes: shelf goods only; the small shop pays for its cases before
the order goes in; the wholesaler bills the shop where the truck stops, and if the bill is higher, each shop
pays for its own cases; goods broken or missing are claimed through that shop by whoever ordered them, and that shop passes recall notices on; anyone in
the deal may call it off before the order goes in, and after that each shop pays for what it ordered; the fee was
drawn, it is not a middle or a fair price; get the wholesaler's written permission first.

## 4. Dock server: `sites/dock/worker.mjs` (Cloudflare Worker + one SQLite Durable Object class `Ride`)

Static files are served by the assets layer (needed for `_headers`), missing pages included. Only `/api/*` gets
an answer written by the Worker. JSON in and out. No cross-origin headers on `/api/*`. Changes need `POST` and
an `Origin` equal to the dock's. No key ever travels in a request address: links carry keys only after the `#`.

| Call | Body or header | Reply |
|---|---|---|
| `POST /api/rides` | `{sample:true, as}` or `{hosts:[...], riders:[...], miles}` | `{ok, id, offers, offersHash, lock, keys:{partyId:inviteKey}}`; for a sample `keys` holds only the shop the visitor plays, and `views:{partyId:key}` the other three |
| `GET /api/rides/:id` | | `{ok, id, offers, offersHash, seed, status, sample, closesAt, parties:[{id,name,role,sealed,approved}], facts:{hosts,riders,miles}, events}`; `seed` is null until the deals are worked out |
| `POST /api/rides/:id/seal` | `{key, newKey, lock, offersHash, limits, houseRules?}` | `{ok, status}` or `{ok:false, field, reason}` |
| `GET /api/rides/:id/deal` | header `X-Ride-Key` | `{ok, status, terms, position, lasts, dealHash, approvals, waitingFor, houseRules:[{id,name,rules:[line]}], without, reason}` for that party only |
| `POST /api/rides/:id/approve` | `{key, dealHash}` | `{ok, status}`; refused when the terms are not the ones that party saw |
| `POST /api/rides/:id/cancel` | `{key, reason}` one of `cooler`, `order`, `road`, `closed`, `rules`, `other` | `{ok, status}` |

- Ride `status` (public): `open` (waiting for limits) -> `settled` (worked out), or `canceled` or `expired`.
- Party `status` (in the replies to seal, deal, approve and cancel): `open` -> `deal` (say yes) -> `agreed`
  (everyone in this deal said yes) | `canceled` | `expired`; or `none` (the ride is worked out without this shop).
- **The list.** `offers` is the number of listed deals, `offersHash` the SHA-256 of the ordered list, fixed at creation.
  The seed stays on the server until the ride is settled. A seal call names the `offersHash` its browser saw and is
  refused when it differs. Before working out the deals, the server hashes the rebuilt list; if it no longer matches,
  it cancels the ride and deletes everything sealed. The same happens at the next call when an open ride was started
  under other rules (`RULES`). The reason is then `update`.
- **Keys** are 32 hex digits, one per party, compared in constant time, stored only as SHA-256. Whoever starts a ride
  gets every invite key, to pass on. Sealing swaps the invite key for `newKey`, which the sealing browser made and
  saved before it sent it, so whoever started the ride can no longer open that shop's part. A seal call whose
  `newKey` already opens this shop's part answers `ok` and changes nothing: a lost reply can be sent again.
  Approving or canceling twice answers `ok` too. Any other second seal is refused.
- **The lock.** `lock` is 32 more hex digits, made at creation, given out once with the keys and stored only as SHA-256.
  Every seal call brings it. Sealed limits are stored only locked with it (AES-GCM, a fresh number each time, bound
  to the ride and the shop, all filled up to one length); the last shop's limits are never stored at all. Reason: Cloudflare keeps a recovery
  history of stored data for 30 days. When the last party seals, the server unlocks the limits, works out the deals
  and deletes everything sealed in the same step, keeping only the terms. A new ride needs every shop to seal again.
- **House rules** are words for the other shops, so they are not sealed: at most 500 letters in ten lines, sent along with the limits of a real ride.
  They stand in readable form in the ride. Only the shops in the same deal get them, together with the terms, so the shop where the truck
  stops reads them once the small shops have said yes. They go when the ride is canceled or closes. A sample ride keeps none: its shops have
  theirs on their own sites.
- **Who says yes first.** The small shops answer first. Until every small shop in a deal has said yes, the shop where
  the truck stops gets no cases, no order values and no `dealHash`, only `waitingFor` (names). Then it sees them and
  answers last. When a deal is canceled or expires, the numbers are deleted, and its place on the list with them: the draw would give the deal back.
- Approving and canceling act on the party's own deal only. Any party may cancel an open ride.
- `events`: what happened, in order: `{at, what, party}` with `what` one of `started`, `sealed`, `settled`,
  `approved`, `canceled`. No terms, no limits, no reasons.
- **How long.** `closesAt` is 7 days after the start for an open ride, then 7 days after settling, and 30 days after
  everyone agreed. At that moment keys, limits and terms are deleted; the id, the facts and the status `expired` stay
  30 days more, so a late visitor gets an answer. An alarm does this, tries again an hour later if it fails, and every call
  checks `closesAt` first, so nothing depends on the alarm. A canceled ride is deleted after a day.
- **Against abuse.** 8 KB per body; at most `MOST` shops and truck days, no two shops with the same name; 20 new rides and 60 sample
  rides an hour per IPv4 address or IPv6 /64 (people in one office share an address); 100 a day per IPv6 /48; 1,000 real and 1,000 sample rides a day, counted apart; Cloudflare's rate limiting binding in front of every `/api` call (120 a
  minute per address). Bad paths and ids are refused before any Durable Object is touched.
- **Sample rides.** The visitor plays one of the four sample shops (`as`, `plum` when left out). The other three seal at
  creation from the secret `SAMPLE_LIMITS` (JSON, one entry per shop; read again when the ride is worked out, never
  stored with the ride) and say yes to any deal inside their limits when it is their turn. The page says so. The keys in `views`
  open what each of the other three sees (`GET /deal`), so that one visitor can look at a deal from every side; approving or
  canceling with one is refused (403, `the dock plays this shop: you can only look`). Local
  values live in `sites/dock/sample-limits.local.json`, which is git-ignored.
- Never log a body, a key, the lock or a limit.

Sample facts (public): Bell & Daughters Market, Bell Crossing, truck on Tuesday; Cottonwood Foods, Cotton Draw,
truck on Thursday; Plum Hollow Grocery, Plum Hollow, 18 miles from Bell Crossing and 22 from Cotton Draw; Tansy Corner
Store, Juniper Bend, 12 miles from Bell Crossing and 47 from Cotton Draw.

| Shop | Local sealed values | What the page fills in when the visitor plays it |
|---|---|---|
| plum | 16 cases, $480, top cost $3.90, Thu, any window, 30 miles | 14 cases, $420, top cost $4.00, Tue and Thu, midday and afternoon, 30 miles |
| tansy | 30 cases, $1,050, top cost $2.50, Tue Wed Thu, any window, 20 miles | 24 cases, $840, top cost $2.75, Tue Wed, any window, 20 miles |
| bell | room 120, lowest fee $0.75, bill $4,500, Tue, midday | room 100, lowest fee $1.00, bill $4,000, Tue, midday and afternoon |
| cottonwood | room 70, lowest fee $1.25, bill $2,600, Thu, afternoon | room 60, lowest fee $1.00, bill $2,400, Thu, midday and afternoon |

With the filled-in values, whichever shop the visitor plays gets a deal, whatever the draw; as Plum Hollow also when
they keep only Tuesday or only Thursday.

## 5. Model proxy: `workers/ai`

`POST /v1/chat/completions` in the OpenAI format, streamed; `GET /v1/models`. Adds free Workers AI
(binding `AI`). Allows only our site addresses, one named model, its own `max_tokens` and a cap on request size. See
`bundle_and_hosting.md` "Paying for visitors' model calls" for every duty. Per visitor and per day caps in one
Durable Object. When the allowance is gone, or no model answers: a normal chat reply with
status 200 and one short sentence that points to AI model settings. The contest's check counts a 429 or 5xx here as "down"; its
hosts name the 200 reply in their FAQ of December 17, 2026. Wrong requests get a 4xx in `text/plain`. Send CORS headers on errors too.

## 6. Agents

Dock network `same_truck`: front agent `dock_clerk` (all `website_*` actions of the dock but one) and `rules_reader` (reads the house rules that owners wrote
on the page, asks the sample shops' own sites for theirs, and compares; it has no action that changes anything) and `recall_reader` (asks AllergyLens Desk, a site
of another team, which foods the FDA lists as recalled; it has no action at all).
Shop network `<shop>_counter`: front agent `shop_counter` (the only one that asks the dock and may pass on the ride ticket)
and `neighbor_reader` (asks the other shops; never gets the ride ticket; no action that changes anything).
Agents read words, ask other sites and explain. They never see sealed limits and never choose terms.
Actions that start a ride, seal, approve or cancel are `irreversible` and always ask first. Details: `docs/PAGES.md`.

## 7. Without AI and without a key

Every step works with ordinary page controls that call the same functions as the agents. Then the free AI. Then
the visitor's own key.

## 8. Look

Winter dusk on the plains and hand-painted grocery signs. Palette from the approved plan page: ink `#2a1230`,
snow `#fbf4f8`, dusk `#5b4a7d`, rose `#f6c5b4`, sign red `#c9243a`, lamp `#ffe58a`. Titles Lilita One, text Karla,
both self-hosted (OFL). Few words, balanced type, no walls of text. WCAG AA, keyboard, 360px phones, reduced motion.

## 9. Done means

- `node conformance/check_site.mjs <url>` from the contest repo ends in `Result: PASS` for all five sites, live.
- Engine, server, proxy and page tests pass. The simulation numbers on the page are read from its output file.
- A full sample deal works with the assistant off, with the free AI, and across two sites' windows.
- No sealed limit appears in any model request, chat, log, public file or other party's screen.
- Every claim on the page is in `docs/FACTS.md` or in a results file.
