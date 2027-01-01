# Same Truck: pages, actions and agents

Read `SPEC.md` first. This file says what each site shows, what its agents may do and what it shares with the
others, so that parts made by different builders fit together. Looks: `design/STYLE.md`. Words: `FACTS.md`.
The kit's own rules win where they are stricter: `skills/agentify-website/` in https://github.com/cognizant-ai-labs/agentic-web.

## 1. The dock's page: one page, in this order

1. **First screen** (built in `design/first-screen.html`): name, one sentence, one short line about agents, sealed limits and
   everyone's yes, town search, "Try it with four sample shops".
2. **Your neighbors**, after a search. A misspelled town whose state is known gets the nearest names in that state to choose from; a ZIP code
   gets told to type the town's name. Real stores around the town, drawn at their true distance and direction, and as
   a list with miles. One is marked as a suggestion: the nearest grocery in a bigger town. The list does not know where a truck stops:
   the page says so above the list and beside the suggestion, and says to call and ask. "Is a store missing? Add it."
   **Would it pay?** Cases a week, road miles and fee give the week's fee, the week's drive and the cost per case; with the order
   value also its share of the order. With what the same goods cost today, driving included, the slip says yes or no and what the shop would
   save or lose a week. Every field takes a number with its unit. While nothing is typed, the slip says in words what the grey example in the
   fields comes to for the picked store; the fields stay empty, because their numbers go on into the letter and the ride. The numbers stay in
   this browser unless a ride is started, and the page says so.
   **What to do next**, in one order: call the neighbor (does a truck stop there, and on what day), ask the wholesaler for written permission
   (the letter, to print or copy; its button is the lit one), start a ride with this shop. The letter has a line for a phone number or an address.
   **Why this exists** follows, before the ride: the words of the owner in Selden, our own count of the government's list, and two facts from North Dakota.
3. **The ride.**
   - A card for every shop: the truck stops here, or too small for the truck; sealed or not yet; for a sample shop, a
     link to its own site.
   - My limits: the form, who can read them, then the envelope closes. While typing it shows what public facts already say:
     "Your drive to Bell Crossing is $27.54 a week, $1.97 a case at 14 cases", and it warns before sealing when no deal on
     the list can ever fit these numbers (`ownLimits`). The field for cases says "shelf goods only, in a slow week, in one trip". Above
     the button it says who reads the limits, and that a locked copy can stay in Cloudflare's backup for 30 days. An invited shop first
     reads who asks for what (`whyInvited`), what this page is, and: "Whoever sent you this link can answer for every other shop here.
     Seal only if you know them."
     Below the limits, and marked "Not sealed", stand the **house rules**: who lifts, when a door closes, what if someone is late, whose boxes. In a
     sample ride they are filled in with those of the shop's own site, and the visitor can change them. Real shops write their own, if they like, and read there
     that the shops in the deal and an AI get to see them, and for how long. At most ten lines and 500 letters; the field says so before anything is sent.
   - In a sample ride a labeled switch, **See this ride as**, with the four shops. It shows the same ride as each of them sees it: before
     the small shops have said yes, the shop where the truck stops sees only their names; afterwards their cases and order values;
     never a limit. Beside the shop the visitor plays it says "you"; at the other three the buttons are off and one line says that the
     dock plays this shop. (The contest's hosts ask for a labeled switch between roles, FAQ of December 17, 2026.)
   - After sealing: "Your private link. Keep it: it is the only way back in", with copy and share.
   - What came out: my slip with what every deal says, then "Say yes" or "Call it off". From the numbers typed in this
     browser the slip also says how much better off I am each week by my own numbers, and below how many cases a week the
     deal costs more than my top cost. Or what was in the way and what I can change (one of these, or all of these), with
     "Try again", which keeps my own last numbers in this browser tab. When another order won the truck, it says that more
     cases or a higher top cost can change that.
   - Before "Say yes", **Have the AI agent ask [the other shops]**: one button that has the assistant ask the own site of every other shop in the deal about
     its house rules and compare them with those in this shop's form. It never asks the own shop's site: the visitor is that shop. It fills in the question and sends it; the visitor still allows the contact. Until
     it was pressed once in a ride it is the lit button of the slip, and "Say yes" is the plain one. The dock's window has no such button.
     When the agents have answered, **what they found stands on the slip**, right above "Say yes": what to settle first, a way out when a third shop offers
     help, rules to read before driving (boxes that nobody promised, a door that closes early on some days), and what fits. "Copy this for ..." puts the open points into a message; until it was pressed, it is the
     lit button. **No word in it is the agent's**: every reason is one of our own sentences, which code picks by the facts, and everything else is a quotation that
     was looked up, under the name of the shop that wrote it. When the page could not read all of the answer, it says so and points to the chat; it never says
     "nothing to settle" then. An answer counts only for the ride whose rules the agent read.
     It is lilac like the agent's words in the chat, says that an AI found it and can miss something, and stays there after everyone has agreed. Only the slip of
     the shop the visitor plays has it.
   - With real shops the slip shows the **house rules** of every shop in the deal in its own words. When at least two of them wrote some, the button
     says "Have the AI agent compare them"; what it finds stands on the slip in the same way. Who wrote none is named, with the four things to ask on the phone.
   - The letter opened from an agreed slip holds that deal: this shop, its cases and order value, the other shop, "We have agreed on terms,
     if you allow it". From a sample ride it carries the tag "Sample". "Back to your deal" leads back.
   - The shop where the truck stops waits until the small shops have said yes, sees their orders, and answers last.
   - For a real ride: each other shop's own link, to pass on. Copy and Share send a sentence with it that says who asks for what and that
     nothing is agreed yet (`invitation`). The page also says that nobody gets a text or an email.
   - What happened: the ride's events.
   - Check the draw: the fingerprint this browser kept from before sealing, the draw, the list worked out again in the
     browser, and the place of my deal in it. It proves that the order was fixed before the limits were sealed.
   - The rides this browser knows.
4. **Ask the dock's AI agent**: the assistant, right under the ride, always in the page and visible. One line says what it can do that the
   forms cannot: read each shop's house rules in the owner's own words, ask that shop's own site, and point out a clash no field covers.
   Another names the four shops' sites it can ask, and a third the site of another team that it asks about recalls, with links. A note says what goes to the AI model, and how large a model must be. Five ready-made questions, the clash first and lit; a press sends the question and
   shows the chat. While a ride is open, a row above the chat leads back to it ("Back to your ride", "Back to your deal"); when the agents' points are on
   the slip, the row says so, and its button is lit and leads to them. The first screen has a link to this part.
5. **How it is kept safe, and how it behaves.** How it is kept safe, with the result of the test in which an AI obeys
   every order planted in other shops' texts (`tests/obedient.json`); what 10,000 made-up weeks show; what one result gives
   away, next to splitting the difference, in one sentence with the table folded under it; what it cannot do yet. Every number comes from
   `FACTS.md`, `data/counts.json` or `sim/results.json`.
6. Footer: sources with dates, licenses, the code, who runs this ("one person's entry ... not a company and not a wholesaler"),
   "sample shops are invented".

A visitor can finish a sample deal with the assistant switched off. One person can use part 2 alone, today.

## 2. The page object of the dock

`js/app.js` exports `App` with `App.page`. Page controls and agents call the same methods. They take and return plain
data, refuse with `{ok:false, reason, field}` and never return a sealed limit.

| Method | Does |
|---|---|
| `findNeighbors({town, state, miles})` | search and stores, from `data/finder.mjs` |
| `workOutCost({cases, orderDollars, miles, feeCents, todayDollars})` | the sum in part 2; `todayDollars`, what the same goods cost the shop now, may be left out |
| `letter()` | the letter's text, from what the page knows |
| `startRide({kind:'sample', as})` or `startRide({kind:'real', me, shops, miles})` | starts a ride and opens it on the page |
| `openRide(link)` | opens a ride from an invite link or from the rides this browser knows |
| `rideState()` | the open ride: shops, who sealed, this shop's status, terms, who wrote house rules (never what), what was in the way, events |
| `houseRules()` | the words of the shops in the deal, for `rules_reader` only. The page notes for which ride they were read |
| `checkTyped()` | what the form warns about before sealing; for the page only, never for an agent |
| `sealTyped()` | seals what is typed in the form; returns only `{ok, status}` |
| `approve({termsId})`, `cancel({reason})` | this shop's own deal |

Invite links: `https://<dock>/#ride=<id>&as=<party>&key=<invite key>&lock=<lock>`. Private links, after sealing:
`https://<dock>/#ride=<id>&as=<party>&key=<own key>&list=<offersHash>`. The page reads the part after `#`, keeps it in this
browser and clears it from the address bar. Before sealing, the browser makes the new key and saves it first, and uses the
same one for every retry. When the day's free requests are used up (429 or no answer), the page says that rides open again
at midnight UTC and that nothing is lost; everything else on the page goes on working.

## 3. The dock's network `same_truck`

`dock_clerk` (front) helps a shop owner find a neighbor, see the cost, run a ride and understand a result.
`rules_reader` compares house rules, which no form asks about ("can I pick up after two?"). For a ride it first reads what the owners wrote on this page and whose
sites to ask; then it asks those shops' own sites. Real shops have no site here, so in their rides it asks nobody. It pictures one pick-up and goes through it
point by point: who lifts, whether a door closes early on some days, what happens when somebody is late, boxes and vehicle, and whether a third shop on the same
truck offers a way out. It has one read action and none that changes anything.
`neighbor_reader` in the kit works the same way, and a test keeps the two methods equal.
`recall_reader` asks a site that another team built, AllergyLens Desk, which foods the FDA lists as recalled. A recall notice goes from customer to customer,
and for a shared order the wholesaler's customer is the shop where the truck stops. So the letter asks the wholesaler to tell both, the slip says that this shop passes
notices on, and the agent lets the other shop look for itself. It is told to send the food and nothing else, in one fixed question; the card shows all of it. Only that
question may keep numbers, for names like 7UP, and amounts of money and counts of cases are blanked in it too. Any other question to that site is blanked like one to a
shop. Under every answer code writes that new recalls can be missing from the list and whom to ask too, because an agent could leave it out. It has no action on this page. The address stands in `sites.config.json` (`recalls`).

**The AI names facts, code draws the conclusion.** Behind each quotation the agent notes in bold what it means, such as **Needs help: yes.** or **Help there: at
times.** `conclude()` in `kit/chat-care.js` collects the notes on a point over all its lines and works out whether it fits. Before December 31, 2026 the agent gave
the verdict itself. Then a changed date in its input was enough to turn "the forklift does it" into a clash, with every fact right.

What is code about that answer, in `kit/chat-care.js`, on all five sites:
- **It goes straight to the visitor.** The agents that read other shops' words can do nothing on this page. The agent that can act (`dock_clerk`,
  `shop_counter`) never gets to read those words, also not later: the chat's memory keeps only a note that they were asked. After a shop had its
  say, the message shows words only: buttons, forms and links from the agents are dropped, because a press speaks for the visitor. The marks that Markdown, JSON
  and the runtime's own tags are made of go too, because the runtime still unwraps those after us. A shop that fails or takes longer than 45 seconds is
  reported in our words, because the runtime's repeat what stands in the shop's files.
- **What must be settled stands first**, what fits below it. Each note has its own values. One that is written in another way counts for nothing, and then the
  answer never comes to "nothing to settle". That also takes a whole sentence of two shops, in a ride of the driver and the shop where the truck
  stops. In a real ride nobody reads the others' rules before there is a deal, so a stranger cannot plant that. On a sample shop's own site everybody can read them: there an AI
  that obeys can still be made to say it in the chat (`falseAllClear` in `tests/obedient.json`).
- **Only words that a shop really wrote carry a point.** Every quotation is looked up in what the shop it is ascribed to answered in this message. Words that it
  did not say lose their quotation marks and get a note, and the line under the answer counts them.
- **The line under every answer** says what was looked up, asked and changed. It is drawn in a look that no agent can write in.

What this cannot stop: a shop that says something untrue about itself. And the names and towns that somebody typed into a ride do reach the agent
that can act; the page's own dialogs stand behind it.

| Action (`website_...`) | Effect | Agent | Notes |
|---|---|---|---|
| `find_neighbors` | read | clerk | `{town, state?}`; asks which one when several towns share a name |
| `work_out_cost` | read | clerk | |
| `get_ride` | read | clerk | `rideState()`; says plainly that limits are not in it |
| `get_letter` | read | clerk | |
| `read_house_rules` | read | rules_reader | `{driver, truckStopsAt, alsoPicksUpThere?, when, theirWords:[{shop, rules}], wroteNone, askNext, asksNobody?, roles}`; `look/chat-care.js` treats `theirWords` like another site's answer; after `asksNobody` (real shops) no other site can be asked; `roles` (who drives where) goes to the conclusion and to no AI. Without a deal on the page: `{askNext, thisRide}`, because the question can still be about the sample shops |
| `start_ride` | irreversible | clerk | the dialog says what the dock will store and for how long |
| `seal_limits` | irreversible | clerk | takes nothing: it seals what the visitor typed on the page. The dialog shows the numbers; the agent never does |
| `approve_deal` | irreversible | clerk | takes `termsId` from `get_ride`; the dialog shows the slip |
| `cancel_ride` | irreversible | clerk | takes a listed reason |

`termsId` is a random mark that this browser makes for the terms on the page; new terms get a new one. Agents never get the server's
`dealHash`: it covers the case count, so whoever has it can find the count by trying 1 to 400.

The clerk never asks for limits in the chat. If someone types them there anyway, it says that the form is the private way.
Partners of `rules_reader`: the four shop networks. Partner of `recall_reader`: AllergyLens Desk. Its answer is a stranger's like any other: a card first, its words in a
bubble of their own, straight to the visitor and never to `dock_clerk`. It is no shop: nothing that stands on its words gets onto the slip, and next to a comparison only the
comparison is the answer.
A site that is asked can ask nobody else, also not through a tool with an address of its own. It gets eight AI calls a message, so that one "Allow" cannot use up the free AI
of a day. An agent of it is taken away when half of its tools or more ask others, and any other loses only the asking. AllergyLens Desk's
recall agent stays by one tool, so a small change over there can switch the look-up off; then our agent says that it found nothing out.

## 4. What the dock shares with other sites (its bridge)

| Action | Effect | Who may call | Private context |
|---|---|---|---|
| `find_neighbors`, `work_out_cost` | read | every site | none |
| `get_my_ride` | read | the four shops | reads `ride_ticket` |
| `open_ride_window` | irreversible, confirmed in the dock's own window | the four shops | reads and writes `ride_ticket` |

`open_ride_window` takes `{shop}` only (`plum`, `tansy`, `bell` or `cottonwood`). With no ride in this chat it shows the limits form for that shop in a new sample
ride; otherwise it shows that ride where it stands. There the owner seals, says yes or calls it off. It returns what
happened (`status`, the terms or what was in the way) and never a limit.

`ride_ticket` is `<ride id>.<party>` and holds no secret. The kit's runtime prints every private value in the chat ("Private to
you"), so a real key there could be read off a screen or a video. The owner's key stays in the dock's own browser storage: the
window saves it there when the owner seals and finds it again the next time; if it is gone, the window asks for the private link.
**Three minutes.** The kit gives a call to another site's window 180 seconds, the click on "Open" included, and closes the window when the
call ends. So the window says how long it stays, and shortly before the end it answers by itself with where the ride stands and the
ticket. Nothing sealed is lost: the next call, or the link "Open this ride on the dock's page", goes on from there. When the kit ends the call first, the chat never gets the ticket; so the window notes a sealed ride in the dock's own
browser storage until an answer has gone out, and the next call without a ticket opens that ride.

`get_my_ride` answers from the ride's public state only: who has sealed, who said yes, what happened, and where to see the deal.
The ticket still travels as private context (`sly_data`), so no model can get the ride's number wrong or pass it on.

## 5. The shop sites

One template in `kit/`, one settings file for each shop: name, town, role, truck days or usual order in words, pick-up
times, road miles to the others, house rules in the owner's own words, partners, place for the forecast. `kit/make-shop.mjs`
turns a settings file into a finished site. Every page says "Sample shop" where it cannot be missed.

The page: the shop's own sign and scene with a link "Ask our AI agent" to its assistant, what it says about itself, its house rules, the forecast for the next pick-up
days, and its assistant. The forecast is real: the US National Weather Service, for Hoxie, Kansas, the area the real
story comes from, and the page says so.

Network `<shop>_counter`: `shop_counter` (front) answers for its own shop, speaks for its owner and is the only agent that
asks the dock; `neighbor_reader` asks the other shops, compares their words with what this owner needs, and points out what
no form would catch.

Private context: only `shop_counter` has `allow` rules, and only for `ride_ticket` (from the dock, to the dock, and back to the
visitor). A `to_downstream` rule sends the value to every partner that agent calls, so the agent that calls other shops has
none. The same holds on the dock: `rules_reader` has no `allow` rules.

| Action | Effect | Shared with |
|---|---|---|
| `get_shop_facts` | read | every site |
| `get_truck_days` | read | every site |
| `get_forecast` | read | every site |

House rules must hold something that matters to a neighbor and that no field covers, for example who lifts the cases, when
the back door closes early, or bringing your own boxes.

A small shop's agent asks the shop where the truck stops first, then the dock. One message, one step: a network can be
asked once per message.

## 6. Addresses

`sites.config.json`: `local` uses `http://localhost:8800` for the dock, `8801` to `8804` for plum, tansy, bell and cottonwood, and
`8805` for the proxy; `live` uses the names under `prairie-shops.workers.dev` (registered December 28).
`node build.mjs [local|live] [site ...]` writes `dist/<local|live>/<site>`: the dock from `sites/dock/public`, a shop from
`makeShop(settings, out)` in `kit/make-shop.mjs` and `kit/shops/<shop>.json`. It adds `look/` (the files of `design/` that pages use, fonts
included), `runtime/` (from `vendor/`, unchanged), for the dock also `engine/deal.mjs` and `data/results.json`; fills in `%DOCK%`,
`%PLUM%`, `%TANSY%`, `%BELL%`, `%COTTONWOOD%`, `%AI%`, `%MODEL%`, `%RECALLS%` and `%RECALLHOST%`; runs the kit's build when the site has a `.hocon`; writes `_headers`
(open files, content policy); and fails on leftovers or when a live file names this computer. A site's own scripts, styles and
data must come from its own address: the content policy allows no others.

Every manifest: `llm_router.base_url` is `%AI%/v1` with `publisher_funded: true`; `byok_router` is `https://api.otari.ai/api/v1`; `theme.primary` is `#9c1a30`.
Every network: `model_name` is `%MODEL%`.
