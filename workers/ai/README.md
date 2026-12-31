# Model proxy

Pays for visitors' chat out of the free Workers AI allowance. Contract: section 5 of `docs/SPEC.md`.

- `POST /v1/chat/completions`: OpenAI format, streamed only. `GET /v1/models`: the one model.
- In each site's `agent-manifest.json`: `"llm_router": { "base_url": "https://<this worker>/v1", "publisher_funded": true, ... }`
- In each network file: `"model_name": "@cf/google/gemma-4-26b-a4b-it"`. Any other name is refused.

## Models

Checked on 27 December 2026 in Cloudflare's [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/),
[catalog](https://developers.cloudflare.com/workers-ai/models/) and
[changelog](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/).
Both run on the free plan (10,000 neurons a day; Cloudflare writes that they start anew at 00:00 UTC, but on December 31, 2026 it still refused half an hour later) and support tool calls.

| | Neurons per million tokens, in / out | Why |
|---|---|---|
| Main: `@cf/google/gemma-4-26b-a4b-it` | 9,091 / 27,273 | The best of five free models at comparing two shops' rules, tried on December 30, 2026. Known fault: its tool parser can turn `null` into `"null"` ([issue 695](https://github.com/cloudflare/ai/issues/695)). |
| Fallback: `@cf/zai-org/glm-4.7-flash` | 5,500 / 36,400 | Cheap and good at calling tools, but it compares badly and at temperature 0 once repeated one sentence until it was cut off. |

When the main model is silent for 6 seconds before its first words, it is asked once more. The fallback runs when it is silent again, full, withdrawn or failing. When a model
goes silent in the middle of its words, the reply ends with a plain sentence; in the middle of a tool call the connection breaks.
Both run at temperature 0: at its own setting GLM now and then answered in Chinese or made everything up.
Thinking is switched off for both, because it is billed as output.

## Limits

They are constants at the top of `index.mjs`.

| Limit | Value | Reply |
|---|---|---|
| All visitors, per UTC day | 9,000 neurons | a chat reply that asks for the visitor's own key |
| One visitor (IPv4 address or IPv6 /64), per UTC day | 3,000 neurons | the same |
| Request size | 64 KB | 413 |
| Answer length | 1,024 tokens | the answer is cut |

One question is several calls. Measured on December 30, 2026: a question to one site took 1 to 2 calls and 13 to 63 neurons, a question about a
clash between two shops 7 to 8 calls and 146 to 177. So a day holds roughly 50 to 60 clash questions for all visitors together,
and one visitor's share 17 to 20.
The chat reply has status 200, also when no model answers: the contest's check counts a 429 or 5xx from a site's own AI as "down", and its
hosts name this way out in their FAQ of December 17, 2026.

Each call is booked at the highest price of one full try and corrected when the answer ends. A call that stalls twice can cost more than was booked;
the 1,000 neurons between our day and Cloudflare's leave room for that. Visitor addresses are kept only
for this count and deleted within two days. No message, header or address is logged.

## Run

```sh
node --test "workers/ai/test/*.test.mjs"                                  # from the repository root; no account needed
npx wrangler dev --config workers/ai/wrangler.jsonc --var "ALLOWED_ORIGINS:http://localhost:8080"
npx wrangler deploy --config workers/ai/wrangler.jsonc
```

Before deploying, put the live address of every site in `ALLOWED_ORIGINS` in `wrangler.jsonc`, separated by spaces.
While it is empty, every request is refused. `wrangler dev` needs a Cloudflare sign-in, because Workers AI has no local
version, and it spends the same daily allowance.
