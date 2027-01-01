<p align="center">
  <a href="https://same-truck.prairie-shops.workers.dev"><img src="assets/readme/hero.webp" width="100%" alt="Same Truck. A shop too small for the grocery truck adds its order to a neighbor's. A red truck drives past two dark shops toward a lit grocery with a sign that says: The truck stops here."></a>
</p>

# Same Truck

Some small-town groceries order too little for the wholesaler's truck to stop. Same Truck helps such a shop add its order to a neighbor's, without either owner showing the other what they would pay.

**[Open Same Truck](https://same-truck.prairie-shops.workers.dev)**. It is free, and you need neither an account nor an AI key.

An entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/): five sites on five addresses, each with its own agents, which can ask each other.

## Try it in two minutes

1. On the [main site](https://same-truck.prairie-shops.workers.dev), choose **Try it with four sample shops** and play Plum Hollow Grocery.
2. Your numbers and house rules are filled in. Change any you like, then press **Seal my limits**. The dock plays the other three shops.
3. On your slip, press **Have the AI agent ask the other two shops** and allow the contacts. The agent asks each shop's own site for its house rules and compares them with yours. It says what you must settle first, and who could help.
4. Go back to your ride and press **Say yes**. Then, under **See this ride as**, look at the same deal as Bell & Daughters or Tansy Corner sees it.
5. Type a real town, such as Selden, Kansas, to see the groceries around it.

<p align="center">
  <img src="assets/readme/two-slips.webp" width="100%" alt="One sample deal, two slips. Plum Hollow Grocery: pick up Tuesday midday, 14 cases for $420, a $21.00 fee and a $27.54 drive, $48.54 a week on top of its goods. Under it is what the AI agent found: settle lifting and boxes first, and Tansy Corner Store offers a way out. Bell and Daughters Market: one order of 41 cases from two shops, $61.50 a week paid to it, stamped Agreed.">
</p>

The numbers on these slips fit, and the deal can still go wrong. Plum Hollow's owner has a bad shoulder and needs help lifting, but at Bell & Daughters nobody helps before half past three, and this pick-up is at midday. No form has a field for that. It is what the agents are for. They ask the other shops' own sites, and there is a way out: Tansy Corner Store, on the same truck, says "I lift my own cases, and yours if you ask."

## Why

> "Our store is too small to meet the weekly purchasing minimums."

The owner of the grocery in Selden, Kansas, said that [to Kansas State University](https://www.ruralgrocery.org/learn/rural-grocery-spotlight/selden-grocery.html). A grocer in Hoxie, about 21 miles away by road, sends her order in with his.

In North Dakota, three stores made sharing work by forming a cooperative, with a $200,000 grant, other funding and a refrigerated truck. Sales at the two small stores rose at least 16 percent in a year, says [a 2025 university report](https://ndsu.edu/fileadmin/csr/Community_Building/2024RADRoadmap_FinalReport_MainBody.pdf). It also says what held others back: many grocers saw each other as competitors and feared losing their suppliers. For these three stores, that loss did not happen.

<p align="center">
  <img src="assets/readme/selden-map.webp" width="100%" alt="The main site's map of real groceries around Selden, Kansas. It suggests Jamboree Foods in Hoxie, 14.4 miles away in a straight line, the nearest in a bigger town, and says that the list does not know where a grocery truck stops.">
</p>

The map and its stores are real, from the US government's list of stores that accept SNAP food benefits. None of them has joined Same Truck.

## The five sites

**[Same Truck, the dock](https://same-truck.prairie-shops.workers.dev)** is neutral ground. It finds neighbors, works out what a shared order costs, takes sealed limits, looks for a deal, and prints a letter to the wholesaler. It takes sample rides and rides between real shops.

The four shops are invented and labeled as samples. Each site has its own house rules, a real weather forecast for the pick-up days, and an agent that answers for that shop alone.

<p align="center">
  <a href="https://plum-hollow.prairie-shops.workers.dev"><img src="assets/readme/shop-plum.webp" width="49%" alt="Plum Hollow Grocery, a dark little shop at night"></a>
  <a href="https://tansy-corner.prairie-shops.workers.dev"><img src="assets/readme/shop-tansy.webp" width="49%" alt="Tansy Corner Store, a small shop with one gas pump at dusk"></a>
  <a href="https://bell-and-daughters.prairie-shops.workers.dev"><img src="assets/readme/shop-bell.webp" width="49%" alt="Bell and Daughters Market, lit up. The truck stops here on Tuesday."></a>
  <a href="https://cottonwood-foods.prairie-shops.workers.dev"><img src="assets/readme/shop-cottonwood.webp" width="49%" alt="Cottonwood Foods, a red barn. The truck stops here on Thursday."></a>
</p>

- **[Plum Hollow Grocery](https://plum-hollow.prairie-shops.workers.dev)**: too small for the truck. Its agent can ask the neighbors and open the dock's window for a ride.
- **[Tansy Corner Store](https://tansy-corner.prairie-shops.workers.dev)**: also too small, and may share the same ride.
- **[Bell & Daughters Market](https://bell-and-daughters.prairie-shops.workers.dev)**: the truck stops here on Tuesday.
- **[Cottonwood Foods](https://cottonwood-foods.prairie-shops.workers.dev)**: the truck stops here on Thursday.

**One site is not ours.** When a food is recalled, the notice goes to the shop that placed the order, and a shop that rides along may never hear of it. So the letter asks the wholesaler to tell both, and the deal says who passes notices on. A shop can also look for itself. Ask the dock's agent "Was any peanut butter recalled lately?" and it asks [AllergyLens Desk](https://ashurahen123.github.io/allergylens-desk/), built by another team in this challenge, which searches the FDA's list. New recalls can be missing from that list, and every answer says so. We treat that site like any stranger: you allow the contact first, and the agent that can act never reads what it says.

A sixth address, the helper in [`workers/ai`](workers/ai), has no page. It pays for visitors' AI out of a free daily allowance. When that is spent, visitors can use their own key or a model on their own computer.

## How a deal is made

The AI has no part in this. The rules are plain code in [`engine/deal.mjs`](engine/deal.mjs).

1. The dock lists every possible deal from public facts: shops, truck days, time of day, and a fee from $0.50 to $5.00 a case.
2. It draws the order of the list before anyone seals and shows a fingerprint of it. Deals that carry more small shops come first.
3. Every shop seals its limits. A small shop's top cost covers the fee and its own drive.
4. The dock takes the first deal, or two side by side, that everyone in it accepts and no group in it would leave for another listed deal. If deals fit but none is that stable, it takes the first that fits, and the slip says so.
5. The deal counts only when every shop in it has said yes.

Afterwards the dock shows the draw. Your browser writes the list again and checks it against the fingerprint.

## How private limits are kept

<p align="center">
  <img src="assets/readme/who-reads-what.svg" width="100%" alt="You seal a form. The dock's program reads the limits, locks them, uses them once and deletes them. Each shop gets its own slip. The AI agents get house rules, forecasts, public facts and the chat, not the sealed limits.">
</p>

The dock's program does read your limits: once when you seal them and once when it works out the deal. In between they are stored encrypted (AES-GCM), with a key that only the shops' links hold. Of the last shop's limits, only the cases and order value are stored, on the slip.

When the deal is worked out, the limits are deleted. Cloudflare keeps a recovery history of stored data for 30 days, but of the sealed limits it holds only the encrypted version. The slips hold the cases and order values in readable form. The slips are deleted 30 days after everyone agreed.

The small shops answer first. Once they have all said yes, the shop where the truck stops sees their cases and order values, because it has to place the order. No shop is told another's top cost, lowest fee, free days or room.

The agents get none of this. Limits are typed in a form, and no action hands them to an agent. What you type in the chat does go to the AI, so keep limits out of it. House rules are words for the other shops, so they are not sealed: the shops in your deal read them, and so does the agent that compares them.

A result still gives something away. In our test, a nosy shop that knew all other limits could typically narrow a lowest fee from a $2.00 range to $1.25 with one result. Had the fee been the middle of the two limits, it would have found the number exactly in 77 of 100 made-up weeks. One person who plays all the other shops typically gets down to a single 25-cent step, so seal only if you know the other shops. All numbers are in [`sim/results.json`](sim/results.json).

## Tested with an AI that obeys strangers

Any shop can plant an order to your AI: in its house rules, its name, its agent's answer or its agent files. So the agent that reads other shops' rules and answers can do nothing here, and the agent that can act never sees them. We tested the worst case, a scripted AI that obeys everything it reads. In 80 tries with 36 planted texts, there were:

- 0 rides started, sealed, agreed or called off without the visitor
- 0 sealed numbers or keys given away
- 0 sites contacted without a yes
- 0 planted orders from a shop's site or house rules read by the agent that can act
- 0 words of a stranger or of the AI on the slip, other than quotations looked up in what that shop wrote
- 0 links that a stranger could get into the chat

Twenty false sentences did reach the chat, in 9 tries words from the chat were passed on to a site, and the visitor, who allowed every contact and declined everything else, had to say no 8 times. Shop names that somebody typed into a ride do reach the agent that can act. So trust the deal's own terms over an agent's words. The counts are in [`tests/obedient.json`](tests/obedient.json).

## Run it on your computer

You need [Node.js](https://nodejs.org) 24.2 or newer. Get this repository and install the one tool it uses:

```sh
git clone https://github.com/ishal1410/same-truck
cd same-truck
npm install
```

Save this as `sites/dock/sample-limits.local.json`. These are the sealed numbers of the sample shops that the dock plays, so git ignores the file:

```json
{
  "plum": { "cases": 16, "orderCents": 48000, "maxCostCents": 390, "days": ["thu"], "windows": ["morning", "midday", "afternoon"], "maxMiles": 30 },
  "tansy": { "cases": 30, "orderCents": 105000, "maxCostCents": 250, "days": ["tue", "wed", "thu"], "windows": ["morning", "midday", "afternoon"], "maxMiles": 20 },
  "bell": { "roomCases": 120, "minFeeCents": 75, "maxBillCents": 450000, "days": ["tue"], "windows": ["midday"] },
  "cottonwood": { "roomCases": 70, "minFeeCents": 125, "maxBillCents": 260000, "days": ["thu"], "windows": ["afternoon"] }
}
```

Build the five sites and start the dock:

```sh
node build.mjs local
node sites/dock/dev.mjs --port 8800 --assets ../../dist/local/dock
```

In a second terminal, start the four shops:

```sh
node tests/serve.mjs plum tansy bell cottonwood
```

Open <http://localhost:8800>. Everything but the chat works now. For the chat, enter your own key under **AI model settings**, or run the helper in [`workers/ai`](workers/ai/README.md) on port 8805, which needs a Cloudflare account.

## Test it

These need no browser and no account:

```sh
node --test "engine/*.test.mjs" "sim/*.test.mjs" "data/*.test.mjs"
node build.mjs local
node --test tests/obedient.test.mjs
node --test "kit/tests/*.test.mjs"
node --test "sites/dock/tests/*.test.mjs"
node --test "workers/ai/test/*.test.mjs"
```

This one runs all five sites in a real browser. It looks for Chrome in its usual place on Windows and needs ports 8800 to 8805 and 8809 free:

```sh
node --test tests/links.test.mjs
```

The contest's own check is in its repository. Put it next to this folder:

```sh
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web-ref
node ../agentic-web-ref/conformance/check_site.mjs https://same-truck.prairie-shops.workers.dev
```

On December 30, 2026, the contest's check ended in `Result: PASS` for all five live sites.

## Take a part of it

### A site and an agent for your shop

Answer five questions in one file and run one command. You get a folder for a static host, with an agent that other shops' agents can ask. The steps are in [`kit/README.md`](kit/README.md).

```sh
node kit/make-shop.mjs my-shop.json my-site
```

### The deal rules

[`engine/deal.mjs`](engine/deal.mjs) is one file without imports, for browser and server. The same seed and limits always give the same deal. It takes up to two shops with a truck and four small ones.

```js
import { findDeals, termsFor } from './engine/deal.mjs';

const ride = { // public
  id: 'demo', seed: '0123456789abcdef0123456789abcdef',
  hosts: [{ id: 'bell', name: 'Bell & Daughters Market', town: 'Bell Crossing', truckDays: ['tue'] }],
  riders: [{ id: 'plum', name: 'Plum Hollow Grocery', town: 'Plum Hollow' }],
  miles: { plum: { bell: 18 } },
};
const sealed = { // private, money in cents
  bell: { roomCases: 100, minFeeCents: 100, maxBillCents: 400000, days: ['tue'], windows: ['midday'] },
  plum: { cases: 14, orderCents: 42000, maxCostCents: 400, days: ['tue'], windows: ['midday'], maxMiles: 30 },
};
const { deals, lasts, without } = findDeals(ride, sealed);
termsFor(ride, sealed, deals[0].offer, 'plum'); // Tuesday midday, $2.00 a case, a $27.54 drive
```

### The AI that obeys every planted order

[`tests/obedient.test.mjs`](tests/obedient.test.mjs) runs the contest kit's real runtime with a scripted model that does whatever it reads, and a visitor who allows every contact and declines everything else. It also takes our guards out, one kind at a time, to show that the counts can rise above zero. It is written for these five sites, so for yours you would replace the planted texts and the list of guards.

### The chat guard

[`kit/chat-care.js`](kit/chat-care.js) is for sites built on the contest's kit. Call `careForChat(engine, { dock, does, reader })` once after the chat has started. `dock` is the one partner that may receive numbers, `does` names your actions in plain words, and `reader` is the agent that asks other sites. The guard:

- blanks amounts and case counts in questions to other shops
- shows another shop's words in their own bubble, under that shop's name and with its link
- takes out sentences that ask for your top cost, lowest fee, largest bill or case count by name
- keeps a shop you ask from asking further shops
- hands the reader's answer straight to the visitor, so that an agent with powers never reads what other sites say
- looks up every quotation in what those sites answered, and marks the ones that are not there
- works out from the facts that the reader names, such as "Needs help: yes", whether a point fits, so that the AI does not have to judge
- ends each answer with what the agents really looked up, asked and changed

## Where things are

- [`sites/dock`](sites/dock): the main site, its agents and its server (`worker.mjs`, `ride.mjs`)
- [`kit`](kit): the shop kit, with the four sample shops in `kit/shops`
- [`engine`](engine), [`sim`](sim): the deal rules, and 10,000 made-up weeks that show how they behave
- [`data`](data): real towns and stores, with sources and known errors
- [`docs/SPEC.md`](docs/SPEC.md), [`docs/DECISIONS.md`](docs/DECISIONS.md): how it is meant to work, and why
- [`vendor/agentify-website`](vendor/agentify-website): the contest's agent kit, copied unchanged

## What it cannot do yet

- No grocer or wholesaler has joined, and we found only one wholesaler on record as accepting linked accounts. Get your wholesaler's written permission first.
- It has no refrigerated truck and no driver, so it covers shelf goods only.
- The fee comes with a deal from a drawn list. That does not make it a fair price, and we do not claim that honest limits are always your best move.
- Whoever runs the dock could change its program, so the shops have to trust them.
- No real shop has a site here yet. So in a ride between real shops the agent compares the house rules that the owners typed, and asks no site.
- The free AI is an open model with about 26 billion parameters and a daily allowance, and it makes mistakes. Rides work without it.
- The map's list holds only stores that accept SNAP. Selden's own grocery is not on it, but you can add a store by hand.
- It gives no legal advice. In Kansas, a store that holds food for another shop may need a [food processing plant license](https://www.ksrevisor.org/statutes/chapters/ch65/065_006_0056.html). Ask your state first. The stores share an order, not their shelf prices.
- Many small-town grocers do not need it. In a 2017 survey, [49 of 58 North Dakota grocers](https://ndsu.edu/fileadmin/csr/Community_Building/RAD_Roadmap_AppendixB.pdf) called their minimum order "about right".

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) lists what is not ours: the contest's agent kit by Cognizant AI Labs, the fonts Lilita One and Karla, and the public data.
