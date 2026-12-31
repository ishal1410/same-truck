// Runs the worker and its Durable Object in workerd (through miniflare, which wrangler installs).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const ORIGIN = "https://dock.example";
const MAIN = "@cf/google/gemma-4-26b-a4b-it";
const FALLBACK = "@cf/zai-org/glm-4.7-flash";
const today = new Date().toISOString().slice(0, 10);
const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

// The page's own client, from the contest's kit.
const runtime = new URL("../../../vendor/agentify-website/runtime/llm.js", import.meta.url);

let mf;
let visitor = 0;

before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: [
      { type: "ESModule", path: path("./stand-in.mjs") },
      { type: "ESModule", path: path("../index.mjs") },
    ],
    modulesRoot: path(".."),
    compatibilityDate: "2026-12-17",
    durableObjects: { ALLOWANCE: { className: "Allowance", useSQLite: true } },
    bindings: { ALLOWED_ORIGINS: `${ORIGIN} https://plum.example` },
    stripCfConnectingIp: false,
  }));
  await mf.ready;
});
after(() => mf?.dispose());
beforeEach(() => { visitor += 1; });

const post = (name, value) => mf.dispatchFetch(`https://ai.example/test/${name}`, { method: "POST", body: JSON.stringify(value) });
const script = (...steps) => post("script", steps);
const aiCalls = async () => (await mf.dispatchFetch("https://ai.example/test/calls")).json();
const take = async (...args) => (await post("take", args)).text();
const settle = (...args) => post("settle", args);
const sse = (...chunks) => ({ chunks: [...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`), "data: [DONE]\n\n"] });
const delta = (value, finish_reason = null) => ({ id: "c1", object: "chat.completion.chunk", model: MAIN, choices: [{ index: 0, delta: value, finish_reason }] });
const question = { model: MAIN, stream: true, messages: [{ role: "user", content: "Hi" }] };

function send(body, { headers = {}, method = "POST", route = "/v1/chat/completions" } = {}) {
  return mf.dispatchFetch(`https://ai.example${route}`, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/json", "CF-Connecting-IP": `192.0.2.${visitor}`, ...headers },
    ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}

async function assertRefusal(response, status, message) {
  assert.equal(response.status, status);
  assert.match(response.headers.get("Content-Type"), /^text\/plain/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await response.text();
  assert.match(body, message);
  assert.ok(body.length <= 300, "the runtime cuts messages at 300 characters");
}

// The free AI cannot answer, and says so as a normal chat reply. The contest's check counts a 429 or 5xx as "down".
async function assertSays(response, message) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^text\/event-stream/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const chunks = (await response.text()).split("\n").filter((line) => line.startsWith("data: {")).map((line) => JSON.parse(line.slice(6)));
  assert.match(chunks.map((chunk) => chunk.choices[0].delta.content ?? "").join(""), message);
  assert.equal(chunks.at(-1).choices[0].finish_reason, "stop");
  assert.ok(chunks.every((chunk) => !chunk.error && chunk.model === MAIN));
}

// Read a reply with the runtime's own client, exactly as the page does.
async function askAsPage(body = question) {
  const { LlmClient } = await import(runtime);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => mf.dispatchFetch(url, {
    method: init.method,
    body: init.body,
    headers: { ...init.headers, Origin: ORIGIN, "CF-Connecting-IP": `192.0.2.${visitor}` },
  });
  try {
    return await new LlmClient({ baseUrl: "https://ai.example/v1", publisherFunded: true }).chat(body);
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("a plain answer is streamed as OpenAI chunks", async () => {
  await script(sse(delta({ role: "assistant", content: "Hello" }), delta({ content: " there" }, "stop")));
  const response = await send(question);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^text\/event-stream/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await response.text();
  const chunks = body.split("\n\n").filter(Boolean).map((line) => line.replace(/^data: /, ""));
  assert.equal(chunks.pop(), "[DONE]");
  assert.deepEqual(chunks.map(JSON.parse).map((chunk) => chunk.choices[0].delta.content), ["Hello", " there"]);

  const [[model, input, options], ...rest] = await aiCalls();
  assert.equal(rest.length, 0);
  assert.equal(model, MAIN);
  assert.deepEqual(options, { rejectIfBusy: true });
  assert.deepEqual(input, {
    messages: question.messages,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: 1024,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
});

test("the runtime is available for the tests below", () => assert.ok(runtime));

test("the runtime reads a tool call split over several chunks and over byte boundaries", async () => {
  const whole = sse(
    delta({ tool_calls: [{ index: 0, id: "chatcmpl-tool-1", type: "function", function: { name: "website_find", arguments: "" } }] }),
    delta({ tool_calls: [{ index: 0, function: { arguments: '{"town":' } }] }),
    delta({ tool_calls: [{ index: 0, function: { arguments: '"Selden"}' } }] }),
    delta({ tool_calls: [{ id: null, type: null, function: { name: null, arguments: "" } }] }),
    delta({}, "tool_calls"),
  ).chunks.join("");
  await script({ chunks: whole.match(/[^]{1,17}/g) });
  const tools = [{ type: "function", function: { name: "website_find", description: "Find", parameters: { type: "object", properties: {} } } }];
  const result = await askAsPage({ ...question, tools });
  assert.deepEqual(result.toolCalls, [{ id: "chatcmpl-tool-1", type: "function", function: { name: "website_find", arguments: '{"town":"Selden"}' } }]);
  assert.equal(result.finishReason, "tool_calls");
  const [[, input]] = await aiCalls();
  assert.deepEqual(input.tools, tools);
  assert.equal(input.tool_choice, "auto");
});

test("the runtime reads two tool calls", async () => {
  await script(sse(
    delta({ tool_calls: [{ index: 0, id: "a", type: "function", function: { name: "one", arguments: '{"n":1' } }] }),
    delta({ tool_calls: [{ index: 0, function: { arguments: "}" } }] }),
    delta({ tool_calls: [{ index: 1, id: "b", type: "function", function: { name: "two", arguments: "{}" } }] }, "tool_calls"),
  ));
  const { toolCalls } = await askAsPage();
  assert.deepEqual(toolCalls.map((call) => [call.id, call.function.name, call.function.arguments]), [["a", "one", '{"n":1}'], ["b", "two", "{}"]]);
});

test("Cloudflare's own chunk format is translated", async () => {
  await script(sse({ response: "Looking", p: "abc" }, { response: 6 }, { response: "", tool_calls: [{ name: "one", arguments: { n: 1 } }, { name: "two", arguments: {} }] }, { response: "", usage: { prompt_tokens: 5, completion_tokens: 2 } }));
  const result = await askAsPage();
  assert.equal(result.content, "Looking6");
  assert.deepEqual(result.toolCalls.map((call) => [call.function.name, call.function.arguments]), [["one", '{"n":1}'], ["two", "{}"]]);
  assert.equal(new Set(result.toolCalls.map((call) => call.id)).size, 2);
  assert.deepEqual(result.usage, { prompt_tokens: 5, completion_tokens: 2 });
});

test("a number sent as content becomes text", async () => {
  await script(sse(delta({ content: "It is " }), delta({ content: 6 }), delta({ content: 0 }, "stop")));
  assert.equal((await askAsPage()).content, "It is 60");
});

test("when the main model fails the fallback answers", async () => {
  await script({ error: "3040: Capacity temporarily exceeded, please try again." }, sse(delta({ content: "ok" }, "stop")));
  assert.equal((await askAsPage()).content, "ok");
  assert.deepEqual((await aiCalls()).map(([model, , options]) => [model, options.rejectIfBusy]), [[MAIN, true], [FALLBACK, false]]);
});

const empty = { ...sse(delta({ role: "assistant", content: "" })), stall: true };
empty.chunks.pop(); // no [DONE]

test("a main model that goes silent before its first words is asked once more, and only then the fallback", async () => {
  const ok = sse(delta({ content: "ok" }, "stop"));
  for (const [silences, asked] of [[[empty], [MAIN, MAIN]], [[{ silent: true }, empty], [MAIN, MAIN, FALLBACK]], [[sse(delta({}, "stop"))], [MAIN, FALLBACK]]]) {
    await script(...silences, ok);
    assert.equal((await askAsPage()).content, "ok");
    assert.deepEqual((await aiCalls()).map(([model]) => model), asked);
  }
});

test("a slow last model, and a pause in the middle of an answer, get more time than a first silence", async () => {
  await script(empty, empty, { chunks: sse(delta({ content: "ok" }, "stop")).chunks, wait: 7000 });
  assert.equal((await askAsPage()).content, "ok");
  const [first, ...rest] = sse(delta({ content: "one " }), delta({ content: "two" }, "stop")).chunks;
  await script({ chunks: [first, ...rest], pause: 7000 });
  assert.equal((await askAsPage()).content, "one two");
});

test("when both models go silent the visitor reads the plain sentence", async () => {
  await script(empty, empty, empty);
  await assertSays(await send(question), /not answering right now/);
});

test("a model that stops in the middle of its words: the words stay, and the reply ends with the plain sentence", async () => {
  await script({ chunks: sse(delta({ content: "Bell opens at" })).chunks.slice(0, 1), stall: true });
  await assertSays(await send(question), /^Bell opens at\n\nThe free AI is not answering right now/);
});

test("a model that stops in the middle of a tool call breaks the connection, so half a call is never used", async () => {
  await script({ chunks: sse(delta({ tool_calls: [{ index: 0, id: "a", function: { name: "one", arguments: '{"n"' } }] })).chunks.slice(0, 1), stall: true });
  await assert.rejects(askAsPage());
});

test("when both models fail the visitor reads one plain sentence, and pays nothing", async () => {
  // Each call books about 128 neurons and 200 are left, so the second would be refused if the first were not given back.
  await take(today, `192.0.2.${visitor}`, 2800);
  for (let i = 0; i < 3; i += 1) {
    await script({ error: "5028: deprecated" }, { error: "3040: busy" });
    await assertSays(await send({ ...question, messages: [{ role: "user", content: "x".repeat(30000) }] }), /not answering right now.*⚙ AI model settings/);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await settle(today, `192.0.2.${visitor}`, -2800);
  await script({ error: "5028: deprecated" }, { error: "3040: busy" });
  const { content, toolCalls } = await askAsPage();
  assert.equal(content, "The free AI is not answering right now; try again in a minute, or add your own key in ⚙ AI model settings.");
  assert.equal(toolCalls?.length ?? 0, 0);
});

test("Cloudflare's own daily limit reads like ours, without trying the fallback", async () => {
  await script({ error: "3036: You have used up your daily free allocation of 10,000 neurons." });
  await assertSays(await send(question), /^The free AI is used up for now\. It comes back within a day, and the page works without it\. .*add your own key in ⚙ AI model settings/);
  assert.equal((await aiCalls()).length, 1);
});

test("a fault of our own reads the same, and never as an error", async () => {
  await script();
  await assertSays(await send(question, { headers: { "X-Break": "1" } }), /not answering right now/);
});

test("an error inside the stream breaks the connection, so half a tool call is never used", async () => {
  await script(sse(delta({ tool_calls: [{ index: 0, id: "a", function: { name: "one", arguments: '{"n"' } }] }), { error: { message: "boom" } }));
  await assert.rejects(askAsPage());
});

test("an Authorization header is ignored and never forwarded", async () => {
  await script(sse(delta({ content: "ok" }, "stop")));
  const response = await send({ ...question, api_key: "secret-in-body" }, { headers: { Authorization: "Bearer secret-key" } });
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /secret/);
  assert.doesNotMatch(JSON.stringify(await aiCalls()), /secret|authorization/i);
});

test("CORS preflight", async () => {
  const response = await send(undefined, { method: "OPTIONS", headers: { "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" } });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /POST/);
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  assert.equal(response.headers.get("Vary"), "Origin");
});

test("other origins, and no origin, are refused before any model call", async () => {
  await script();
  for (const origin of ["https://evil.example", "https://dock.example.evil.example", "null", ""]) {
    for (const method of ["POST", "OPTIONS"]) {
      const response = await send(method === "POST" ? question : undefined, { method, headers: { Origin: origin } });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
  assert.equal((await aiCalls()).length, 0);
});

test("the model list names the one model", async () => {
  const response = await send(undefined, { method: "GET", route: "/v1/models" });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual((await response.json()).data.map((model) => model.id), [MAIN]);
  await assertRefusal(await send(undefined, { method: "GET", route: "/v1/other" }), 404, /Not found/);
});

test("bad requests are refused before any model call", async () => {
  await script();
  const cases = [
    ["{", /not valid JSON/],
    ["null", /only runs/],
    [{ ...question, model: "@cf/openai/gpt-oss-120b" }, /only runs @cf\/google\/gemma-4-26b-a4b-it/],
    [{ ...question, stream: false }, /streamed/],
    [{ ...question, messages: [] }, /messages/],
    [{ ...question, messages: [null] }, /message is not/],
    [{ ...question, messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://x.example" } }] }] }, /message is not/],
    [{ ...question, messages: [{ role: "tool", content: "x" }] }, /message is not/],
    [{ ...question, messages: [{ role: "assistant", content: null, tool_calls: [{ id: "a" }] }] }, /message is not/],
    [{ ...question, tools: {} }, /tools must/],
    [{ ...question, tools: [{ type: "function", function: {} }] }, /tool is not/],
  ];
  for (const [body, message] of cases) await assertRefusal(await send(body), 400, message);
  assert.equal((await aiCalls()).length, 0);
});

test("a tool conversation reaches the model with known fields only, and max_tokens is ours", async () => {
  await script(sse(delta({ content: "ok" }, "stop")));
  const calls = [{ id: "a", type: "function", function: { name: "one", arguments: "{}" } }];
  await (await send({
    ...question,
    max_tokens: 100000,
    messages: [
      { role: "system", content: "Be brief." },
      { role: "assistant", content: null, tool_calls: [{ ...calls[0], extra_content: 1 }] },
      { role: "tool", tool_call_id: "a", name: "one", content: "done" },
    ],
  })).text();
  const [[, input]] = await aiCalls();
  assert.equal(input.max_tokens, 1024);
  assert.deepEqual(input.messages, [
    { role: "system", content: "Be brief." },
    { role: "assistant", content: null, tool_calls: calls },
    { role: "tool", tool_call_id: "a", content: "done" },
  ]);
});

test("a request over 64 KB is refused", async () => {
  await script();
  await assertRefusal(await send({ ...question, messages: [{ role: "user", content: "x".repeat(65 * 1024) }] }), 413, /too long.*⚙ AI model settings/);
  assert.equal((await aiCalls()).length, 0);
});

test("a visitor's daily share, and one IPv6 home counts as one visitor", async () => {
  await script(sse(delta({ content: "ok" }, "stop")));
  assert.equal(await take(today, "2001:db8:0:1", 2990), "ok");
  await assertSays(await send(question, { headers: { "CF-Connecting-IP": "2001:db8:0:1:aaaa::1" } }), /your share.*within a day.*⚙ AI model settings/);
  await assertSays(await send(question, { headers: { "CF-Connecting-IP": "2001:db8:0:1:bbbb::2" } }), /your share/);
  assert.equal((await aiCalls()).length, 0);
  assert.equal((await send(question, { headers: { "CF-Connecting-IP": "2001:db8:0:2::1" } })).status, 200);
  await settle(today, "2001:db8:0:1", -2990);
});

test("a call is charged what it cost, not what was booked", async () => {
  // Booked at about 37 neurons and settled at 10, so 3,000 neurons cover far more than 81 calls.
  await take(today, `192.0.2.${visitor}`, 2900);
  for (let i = 0; i < 6; i += 1) {
    await script(sse(delta({ content: "ok" }, "stop"), { choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, neurons: 10 } }));
    const response = await send(question);
    assert.equal(response.status, 200, `call ${i + 1}`);
    await response.text();
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  // 2,960 are used now, and the next booking still fits; at 2,970 it does not.
  assert.equal(await take(today, `192.0.2.${visitor}`, 39), "ok");
  assert.equal(await take(today, `192.0.2.${visitor}`, 10), "visitor");
  await settle(today, `192.0.2.${visitor}`, -2999);
});

test("the daily total, shown to the visitor by the runtime word for word", async () => {
  await script();
  for (const name of ["x", "y", "z"]) assert.equal(await take(today, name, 2900), "ok");
  for (let i = 0; await take(today, "w", 10) === "ok"; i += 1) assert.ok(i < 30, "the day never fills up");
  assert.equal(await take("2999-01-01", "w", 290), "ok", "a new day starts from zero");
  assert.equal((await askAsPage()).content, "The free AI is used up for now. It comes back within a day, and the page works without it. To chat on now, add your own key in ⚙ AI model settings.");
  assert.equal((await aiCalls()).length, 0);
});

test("addresses from earlier days are deleted", async () => {
  await take("2020-01-01", "old", 1);
  const days = await (await post("alarm")).json();
  assert.ok(days.includes(today) && !days.includes("2020-01-01"));
});
