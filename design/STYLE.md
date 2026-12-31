# Same Truck: how it looks

Winter dusk on the plains, and signs painted by hand. The first screen is the one big picture. After it come small views of the same street, and between them quiet paper, wood and a lamp that is on or off.

**Files.** Load in this order: `tokens.css`, `components.css`, then `first-screen.css` (dock only) and `chat.css` (instead of the kit's `assistant.css`). Copy `fonts/` and `art/` next to them. Copy markup from `components.html`, `first-screen.html` and `chat.html`; do not redraw parts. Pictures are in `shots/`.

## Color
| Token | Use |
|---|---|
| `--ink` | Words and outlines |
| `--snow`, `#fff` | Page, paper |
| `--rose`, `--lilac` | Page bands. Rose is also the consent card: a question, not an alarm |
| `--red` | The name, slip heads, awnings, wax. White on it. Not for body text; use `--red-deep` |
| `--lamp` | Only where a light is on: the one main action, a yes, a picked day, a working agent. Never a background for decoration |
| `--night` | Status line and the agents' window. Set `--focus: var(--lamp)` on any dark or red surface |

`--shade` is for edges only, never text or field borders. Fields use `--ink`, unpicked signs `--edge`.

## Type and space
Lilita One (`--display`) for names, headings and the day on a slip. Karla for the rest, 16px or larger. Sentence case. No small labels above headings. Space in steps of 8px. Lines under 80 characters. Corners: 14px board, 9px part, 4px mark; paper has square corners.

## Light tells who has a truck
A shop with no truck is dark: dark windows, a white sign, no awning. A shop where the truck stops is lit: yellow sign, awning, warm windows. A small shop lights up only in `art/ride-agreed.svg`. The first screen shows the four sample shops: 14 cases, 24 cases and two truck stops. If the sample changes, change `work/gen-scene.mjs`.

## Parts
- **Street** (`.street`): the evening band behind the shop cards. Nothing else goes on it.
- **Shop card**: `data-truck` turns the light on. It holds public facts only.
- **Limits form** (`.limits`): two versions, small shop and truck stop. The sentence that says who reads the limits stands above "Seal my limits" in both. Never drop it. Whoever seals last reads that the program reads the limits once and never stores them.
- **Envelope**: change only `data-state`: `waiting`, `open`, `sealed`, `gone`. The caption says it in words too. Put several in `.envelopes`.
- **Slip**: four versions, all on the sheet: small shop decides, truck stop waits, truck stop decides, agreed. The terms come in two wordings; never show a truck stop the small shop's. They stand above the buttons, never behind a click, until everyone has said yes. The weekly sum is said again beside "Say yes". Dollars never stand alone: say "on top of your goods". In a wide window the slip has two columns, sums left and terms right, with the answer below both. When `lasts` is false, add the "This deal may not last" notice above the terms. The stamp comes only at `agreed`.
- **What the agents found** (`.slip__found`): a lilac note above the slip's answer, lilac like the agent's words in the chat. It is the only part of a slip that an AI wrote, and it says so. Text only.
- **Status line** (`.route`): one picture from `art/`, four lamps, one sentence. `data-on` lights a lamp, `data-stop` crosses it, `aria-current="step"` marks now with a white label. Lamps already reached stay lit. The sentence has `role="status"`.
- **Buttons**: one lit button per group. `--plain` for the other choice, `--stop` for calling off a deal that everyone agreed to. Disabled is a dashed outline. While working: `aria-busy="true"` and the word changes (Seal, Sealing, Sealed).
- **Notice**: `--stop` for a step that failed, with `role="alert"` and the button to do it again; plain for a warning; `--empty` for nothing yet. First line says what happened, second what to do.
- **Private link** (`.keep`): copy, share, and a `role="status"` that says "Copied".
- **Town search**: looking, not found, several towns with one name (`.choices`).
- **Sample tag**: on every invented shop, deal and number. The first screen has one for all its signs.

| Status | Picture | Lamps | Sentence |
|---|---|---|---|
| ride `open` | `open` | Open; now "Sealing" | 2 of 4 shops have sealed their limits. |
| party `deal` | `deal` | Open, Sealed, Deal | There is a deal. Everyone in it must say yes. |
| `deal`, with `waitingFor` | `deal` | the same | There is a deal. The small shops answer first. |
| party `agreed` | `agreed` | all four | Everyone said yes. The ride is on. |
| `none`, `need: any` | `none` | "No deal" crossed | No deal for your shop this time. Change one of these: cost or time. |
| `none`, `need: all` | `none` | the same | No deal for your shop this time. All of these are in the way: cost and time. |
| `none`, `own: true` | `none` | the same | Your own limits rule out every deal here. Then the kinds, as above. |
| `none`, `other-deal` | `none` | the same | A deal with your shop fits, but the truck went with another one. More cases or a higher top cost can change that. |
| `canceled` | `off` | "Canceled" crossed | A shop called it off. |
| `expired` | `off` | "Closed" crossed | This ride closed before everyone answered. |
| `expired`, and the events show that everyone in the deal said yes | `off` | the same | Everyone said yes. The dock kept the deal for 30 days and has now deleted it. |

Every `none` has a "Try again" button.

Kinds in words: cost, time, room, bill, distance. Never say whose.

## Words
American spelling. Say "small shop" and "the truck stops here". Of sealed limits, say that the dock's program reads them when they are sealed and when the deal is worked out, and that they are locked in between. Never that nobody can read them, never that the fee is fair. No counts of deals that fit. Errors say what to type.

## Chat
- `theme.primary` in `agent-manifest.json` must be `#9c1a30`; the runtime puts it over the CSS.
- Markup is the kit's `assistant-section.html`, slots unchanged. Do not restyle single `ns-` parts on one site.
- In `site.js`: `import { chatAccess } from "./chat-access.js"` and call it after boot. It names the message box and makes the agent list work by keyboard.
- Limits are typed in the page's form, never in the chat. The seal dialog reads them from the form, and the action takes no limits as arguments, because arguments reach the model.

## Movement
The truck arrives once. After that, things move only when someone acts: an envelope closes, a lamp goes on. With reduced motion every change is instant.

## Check
`node design/work/check.mjs` renders every page, tests contrast, sideways scroll, target size, painted signs (16px or larger, not cut by the window), keyboard and outside requests, and retakes the pictures. To open the chat yourself: `node design/work/chat-server.mjs`, then http://127.0.0.1:8790/chat.html.

To redraw, from `design/work`: `node gen-scene.mjs ../scene.svg ../art/`, then `node page.mjs`.
