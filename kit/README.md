# A page and an agent for your shop

You run a small shop. This makes you a website with an agent that answers for you: your house rules, your
pick-up times, the forecast for the days a truck comes. It can ask your neighbors' agents, and Same Truck's dock about
sharing a grocery truck.

## Before you start

1. Install [Node.js](https://nodejs.org), version 22 or newer.
2. Get this whole repository, not only the `kit` folder. On its GitHub page: Code, then Download ZIP. Unpack it.
3. Open a terminal and go into the unpacked folder, the one that holds `kit` and `vendor`. For example:
   `cd Downloads/same-truck`. Every command below is typed there.

## Five answers

Copy this into a file called `my-shop.json` in that folder and put your own answers in.

```json
{
  "name": "Miller's Corner",
  "town": "Mill Bend",
  "about": "Groceries, bait and coffee, open when the light is on.",

  "truckDays": [],
  "usualOrder": "Canned goods, flour and pet food.",
  "pickupTimes": "Any afternoon but Friday.",

  "houseRules": [
    "I load my own cases.",
    "Call before you change the day."
  ],

  "neighbors": [
    { "name": "Dry Creek Market", "town": "Dry Creek", "miles": 22, "truckDays": ["wed"],
      "network": "https://dry-creek-market.example/dry_creek_market_counter" },
    { "name": "Lone Elm Foods", "town": "Lone Elm", "miles": 14 }
  ],

  "address": "https://millers.example",
  "forecast": { "place": "Winona, Kansas", "latitude": 39.0628, "longitude": -101.2446, "timeZone": "America/Chicago" }
}
```

1. **Who are you?** `name`, `town`, and `about` in your own words.
2. **Does the truck stop at your door?** `truckDays` is `[]` if not, or days like `["tue"]`. Then your usual order and
   your pick-up times, in words.
3. **What must a neighbor know?** `houseRules`: who lifts, when the back door closes early, whose boxes.
4. **Who is near you?** For each neighbor a name, a town, the road miles and `truckDays`: its days, or `[]` if no truck
   stops there. Leave `truckDays` out if you do not know, and your page says nothing about it. If its site was made with
   this kit, add `network`, the address that the command prints for it. Leave it out otherwise.
5. **Where are you?** `address` is where your site will live. It must start with `https://`. `forecast` is your place on
   the map (the 50 states and Puerto Rico). The longitude has a minus sign. `timeZone` is `America/New_York`,
   `America/Chicago`, `America/Denver`, `America/Phoenix`, `America/Los_Angeles`, `America/Anchorage`,
   `Pacific/Honolulu` or `America/Puerto_Rico`.

The page shows the forecast for your truck days, or for your neighbors' if you have none. If no truck day is known, it shows
the next three days.

Everything in this file is public. Never put your limits in it, such as the most you would pay for a case.

## One command

```
node kit/make-shop.mjs my-shop.json my-site
```

`my-site` is now a finished website. The command prints your agent's address: give it to your neighbors for their file.
To change something, even the name, change `my-shop.json` and run the command again with the same folder. A new name gives your
agent a new address: tell your neighbors.

Look at it first: `node vendor/agentify-website/scripts/serve_site.mjs my-site --port 8080`

## Put it online

Upload `my-site` to any host for static files. Cloudflare reads its `_headers` file, which lets other shops' agents
read yours. On another host, set the same headers there.

## Good to know

- Visitors bring their own AI key, typed into the page's AI model settings. If you run a paid proxy of your own, add
  `"ai": { "address": "https://your-proxy.example/v1", "model": "its-model" }` and they need none.
- If two neighbors have shops with the same name, one of them adds `"id": "another_name"`: small letters, digits and `_`.
- `"look"` picks the shopfront: `porch`, `pumps`, `brick` or `barn`.
- The dock is `https://same-truck.prairie-shops.workers.dev` unless you add `"dock"` with another address.
  A ride with real shops starts on the dock's own page, not in your chat.
- The agent reports the forecast. It is told never to say that a road is safe.

`shops/` holds the four sample shops. `tests/` checks them: `node build.mjs local plum tansy bell cottonwood`, then
`node --test "kit/tests/*.test.mjs"`.
