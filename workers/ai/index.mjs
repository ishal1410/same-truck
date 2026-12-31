// Pays for visitors' model calls out of the free daily Workers AI allowance.
// The contract is section 5 of docs/SPEC.md; prices and limits are explained in README.md.
import { DurableObject } from "cloudflare:workers";

// The one model a request may name. Prices are neurons per token, from
// https://developers.cloudflare.com/workers-ai/platform/pricing/
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const FALLBACK = "@cf/zai-org/glm-4.7-flash";
const PRICES = {
  [MODEL]: { input: 0.009091, output: 0.027273 },
  [FALLBACK]: { input: 0.0055, output: 0.0364 },
};
const HIGHEST = { input: 0.009091, output: 0.0364 };

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TOKENS = 1024;
const DAY_NEURONS = 9000; // Cloudflare gives 10,000 a day
const VISITOR_NEURONS = 3000;

// Some calls get a stream that never ends. So a model that others can follow has this long to its first words.
const PATIENCE_MS = 6000;
// The last model, and every pause in the middle of an answer, have longer: giving up there ends the answer.
const LAST_PATIENCE_MS = 12_000;

// Cloudflare writes that its free AI starts anew at 00:00 UTC. On December 31, 2026 it still refused half an hour later. So no hour is promised.
const BACK = "It comes back within a day, and the page works without it. To chat on now, add your own key in ⚙ AI model settings.";
const SAY = {
  day: `The free AI is used up for now. ${BACK}`,
  visitor: `You have used your share of today's free AI. ${BACK}`,
  tooLarge: "This chat is too long for the free AI; start a new chat, or add your own key in ⚙ AI model settings to keep going.",
  busy: "The free AI is not answering right now; try again in a minute, or add your own key in ⚙ AI model settings.",
};

/** The request is wrong. */
class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** The request is fine, but the free AI cannot answer it. The visitor reads this as a normal reply in the chat. */
class CannotAnswer extends Error {}

/** Neurons used per visitor per UTC day. One object holds them all, so a check and its booking are one step. */
export class Allowance extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS used (day TEXT, visitor TEXT, neurons REAL, PRIMARY KEY (day, visitor))");
  }

  /** Book neurons before a call. Returns "ok", or which limit is in the way: "day" or "visitor". */
  async take(day, visitor, neurons) {
    const { total, mine } = this.sql.exec(
      "SELECT COALESCE(SUM(neurons), 0) AS total, COALESCE(SUM(CASE WHEN visitor = ? THEN neurons END), 0) AS mine FROM used WHERE day = ?",
      visitor, day,
    ).one();
    if (total + neurons > DAY_NEURONS) return "day";
    if (mine + neurons > VISITOR_NEURONS) return "visitor";
    this.sql.exec(
      "INSERT INTO used VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET neurons = neurons + excluded.neurons",
      day, visitor, neurons,
    );
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + 864e5);
    return "ok";
  }

  /** Correct a booking once the real cost is known. */
  settle(day, visitor, difference) {
    this.sql.exec("UPDATE used SET neurons = neurons + ? WHERE day = ? AND visitor = ?", difference, day, visitor);
  }

  /** Forget visitors' addresses from earlier days. */
  alarm() {
    this.sql.exec("DELETE FROM used WHERE day < ?", today());
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(/\s+/).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return text(403, "This service only answers its own sites.", { Vary: "Origin" });
    const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
    try {
      return await route(request, env, ctx, cors);
    } catch (error) {
      if (error instanceof Refusal) return text(error.status, error.message, cors);
      if (error instanceof CannotAnswer) return sayInChat(error.message, cors);
      console.error("proxy failed", error?.name);
      return sayInChat(SAY.busy, cors);
    }
  },
};

async function route(request, env, ctx, cors) {
  const { pathname } = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (request.method === "GET" && pathname === "/v1/models") {
    return Response.json({ object: "list", data: [{ id: MODEL, object: "model", created: 0, owned_by: "workers-ai" }] }, { headers: cors });
  }
  if (request.method === "POST" && pathname === "/v1/chat/completions") return chat(request, env, ctx, cors);
  throw new Refusal(404, "Not found.");
}

async function chat(request, env, ctx, cors) {
  const body = await readBody(request);
  const input = modelInput(body);

  const day = today();
  const visitor = visitorOf(request);
  // Booked at the higher price of the two models and a high token count, then corrected.
  const booked = (body.length / 3) * HIGHEST.input + MAX_TOKENS * HIGHEST.output;
  const allowance = env.ALLOWANCE.get(env.ALLOWANCE.idFromName("all"));
  const answer = await allowance.take(day, visitor, booked);
  if (answer !== "ok") throw new CannotAnswer(SAY[answer]);

  const settle = (neurons) => ctx.waitUntil(allowance.settle(day, visitor, neurons - booked));
  // A model that was dropped has still read the request.
  const read = (model) => (body.length / 4) * PRICES[model].input;
  const dropped = [];
  const wasted = () => dropped.reduce((sum, model) => sum + read(model), 0);
  let reply;
  try {
    reply = await runModel(env.AI, input, dropped);
  } catch (error) {
    settle(wasted());
    throw error;
  }
  // If the visitor leaves mid-answer this never runs and the full booking stays, which errs on the safe side.
  return streamed(passOn(reply, (reported, outputChars) => {
    // Some models report each chunk's usage alone, not a running total, so never go below an estimate from the text.
    settle(wasted() + Math.max(reported, read(reply.model) + (outputChars / 4) * PRICES[reply.model].output));
  }), cors);
}

const streamed = (body, cors) => new Response(body, {
  headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
});

const line = (chunk) => `data: ${JSON.stringify(chunk)}\n\n`;
const DONE = "data: [DONE]\n\n";
const lastWords = (content) => [[{ role: "assistant", content }, null], [{}, "stop"]].map(([delta, finish_reason]) => line({
  id: "free-ai", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: MODEL, choices: [{ index: 0, delta, finish_reason }],
})).join("") + DONE;

// Status 200 on purpose. The contest's check counts a 429 or 5xx from this address as "down", and its hosts say that asking for the
// visitor's key in the chat, with a 200, is fine (FAQ of December 17, 2026, "What if my free allowance runs out?").
const sayInChat = (message, cors) => streamed(lastWords(message), cors);

class Silent extends Error {}
async function inTime(promise, patience) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Silent("silent")), patience); })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Try the main model, then the fallback. A model has the job once its first words are here. dropped gets each one that went silent.
    A silent main model is asked once more: it mostly answers then within a second or two, and better than the fallback. */
async function runModel(ai, input, dropped) {
  const queue = [MODEL, MODEL, FALLBACK];
  while (queue.length) {
    const model = queue.shift();
    const patience = queue.length ? PATIENCE_MS : LAST_PATIENCE_MS;
    let reader;
    try {
      // The main model must not queue: when it is full the fallback is quicker.
      const stream = await inTime(ai.run(model, input, { rejectIfBusy: model === MODEL }), patience);
      if (!(stream instanceof ReadableStream)) throw new Error("no stream");
      reader = stream.pipeThrough(new TextDecoderStream()).getReader();
      const chunks = openAiChunks(reader, model);
      return { model, reader, chunks, first: await inTime(firstWords(chunks), patience) };
    } catch (error) {
      const message = String(error?.message);
      // The message can repeat the request, so log only Cloudflare's error number.
      console.error("model error", model, error instanceof Silent ? "silent" : message.match(/\b\d{4}\b/)?.[0] ?? "unknown");
      if (/\b3036\b|daily free allocation/.test(message)) throw new CannotAnswer(SAY.day);
      if (reader) {
        dropped.push(model);
        reader.cancel().catch(() => {});
      }
      if (!(error instanceof Silent) && queue[0] === model) queue.shift();
    }
  }
  throw new CannotAnswer(SAY.busy);
}

/** Everything up to the first word or tool call. */
async function firstWords(chunks) {
  const first = [];
  for (;;) {
    const { value, done } = await chunks.next();
    if (done) throw new Error("no words");
    first.push(value);
    const { content, tool_calls: calls } = value.choices[0]?.delta ?? {};
    if (content || calls) return first;
  }
}

/** Send the model's chunks to the page, then settle the bill. */
function passOn({ model, reader, chunks, first }, settle) {
  const encoder = new TextEncoder();
  let reported = 0;
  let outputChars = 0;
  let isCalling = false;
  const send = (controller, chunk) => {
    reported = Math.max(reported, costOf(chunk.usage, PRICES[model]));
    const delta = chunk.choices[0]?.delta;
    if (delta) outputChars += (delta.content?.length ?? 0) + JSON.stringify(delta.tool_calls ?? "").length;
    isCalling ||= Boolean(delta?.tool_calls);
    controller.enqueue(encoder.encode(line(chunk)));
  };
  return new ReadableStream({
    start(controller) { for (const chunk of first) send(controller, chunk); },
    async pull(controller) {
      try {
        const { value, done } = await inTime(chunks.next(), LAST_PATIENCE_MS);
        if (!done) { send(controller, value); return; }
        controller.enqueue(encoder.encode(DONE));
        controller.close();
      } catch (error) {
        reader.cancel().catch(() => {});
        // Break the connection, so that the page reports a failure and never acts on half a tool call.
        if (isCalling || !(error instanceof Silent)) controller.error(error);
        else { controller.enqueue(encoder.encode(lastWords(`\n\n${SAY.busy}`))); controller.close(); }
      }
      settle(reported, outputChars);
    },
    cancel: () => reader.cancel(),
  });
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) throw new Refusal(413, SAY.tooLarge);
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Check the request and build the model's input from known fields only. */
function modelInput(bytes) {
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Refusal(400, "The request is not valid JSON.");
  }
  if (body?.model !== MODEL) throw new Refusal(400, `The free AI only runs ${MODEL}.`);
  if (body.stream !== true) throw new Refusal(400, "The free AI only sends streamed replies.");
  if (!Array.isArray(body.messages) || !body.messages.length) throw new Refusal(400, "messages must be a list with at least one entry.");
  const input = {
    messages: body.messages.map(cleanMessage),
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: MAX_TOKENS,
    // At its own setting GLM now and then answered in Chinese, or made everything up.
    temperature: 0,
    // Both models think by default, and thinking is billed as output.
    chat_template_kwargs: { enable_thinking: false },
  };
  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools)) throw new Refusal(400, "tools must be a list.");
    if (body.tools.length) Object.assign(input, { tools: body.tools.map(cleanTool), tool_choice: "auto" });
  }
  return input;
}

function cleanMessage(message) {
  const { role, content, tool_calls: calls, tool_call_id: callId } = message ?? {};
  const bad = new Refusal(400, "A message is not in the expected format.");
  if (role === "assistant" && calls !== undefined) {
    if (!Array.isArray(calls) || !(content == null || typeof content === "string")) throw bad;
    return {
      role,
      content: content ?? null,
      tool_calls: calls.map((call) => {
        const { name, arguments: args } = call?.function ?? {};
        if (![call?.id, name, args].every((value) => typeof value === "string")) throw bad;
        return { id: call.id, type: "function", function: { name, arguments: args } };
      }),
    };
  }
  if (!["system", "user", "assistant", "tool"].includes(role) || typeof content !== "string") throw bad;
  if (role !== "tool") return { role, content };
  if (typeof callId !== "string") throw bad;
  return { role, content, tool_call_id: callId };
}

function cleanTool(tool) {
  const { name, description, parameters } = tool?.function ?? {};
  const isObject = parameters && typeof parameters === "object" && !Array.isArray(parameters);
  if (tool?.type !== "function" || typeof name !== "string" || !name
    || !(description === undefined || typeof description === "string")
    || !(parameters === undefined || isObject)) {
    throw new Refusal(400, "A tool is not in the expected format.");
  }
  return { type: "function", function: { name, description, parameters } };
}

/**
 * Read a Workers AI stream as OpenAI chunks. Workers AI sends either OpenAI chunks or its own
 * {response, tool_calls} chunks, and both have quirks that the page's runtime would trip over.
 */
async function* openAiChunks(reader, model) {
  const state = { model, calls: 0 };
  let buffer = "";
  for (;;) {
    const { value = "", done } = await reader.read();
    const lines = (buffer + value).split("\n");
    buffer = done ? "" : lines.pop();
    for (const text of lines) {
      let chunk = null;
      try { chunk = JSON.parse(text.replace(/^data:/, "")); } catch { /* an empty line, or [DONE] */ }
      if (!text.startsWith("data:") || !chunk || typeof chunk !== "object" || Array.isArray(chunk)) continue;
      if (chunk.error || chunk.errors?.length) throw new Error("The model stopped with an error.");
      yield toOpenAiChunk(chunk, state);
    }
    if (done) return;
  }
}

function toOpenAiChunk(chunk, state) {
  if (!Array.isArray(chunk.choices)) {
    const { response, tool_calls, finish_reason = null, usage } = chunk;
    chunk = {
      object: "chat.completion.chunk",
      model: state.model,
      choices: [{ index: 0, delta: { content: response, tool_calls }, finish_reason }],
      usage,
    };
  }
  const delta = chunk.choices[0]?.delta;
  if (!delta) return chunk;
  // A token such as "6" can arrive as the number 6: https://github.com/cloudflare/ai/issues/651
  if (delta.content != null) delta.content = String(delta.content);
  if (delta.tool_calls) {
    delta.tool_calls = delta.tool_calls.flatMap((piece) => cleanPiece(piece, state));
    if (!delta.tool_calls.length) delete delta.tool_calls;
  }
  return chunk;
}

function cleanPiece(piece, state) {
  let { id, index } = piece;
  const name = piece.function?.name ?? piece.name;
  let args = piece.function?.arguments ?? piece.arguments;
  // Workers AI can end a call with a piece whose fields are all null. The runtime would take it for a new call.
  if (!id && !name && !args) return [];
  if (args != null && typeof args !== "string") args = JSON.stringify(args);
  // A whole call in Cloudflare's own format has neither an id nor an index.
  if (!id && index == null && name) {
    index = state.calls++;
    id = `call_${crypto.randomUUID()}`;
  }
  return [{
    ...(index != null && { index }),
    ...(id && { id, type: "function" }),
    function: { ...(name && { name }), ...(args != null && { arguments: args }) },
  }];
}

function costOf(usage, price) {
  const cost = Number(usage?.neurons) || (usage?.prompt_tokens * price.input + usage?.completion_tokens * price.output);
  return Number.isFinite(cost) ? cost : 0;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** Cloudflare sets this header itself. One IPv6 home owns a whole /64, so count that as one visitor. */
function visitorOf(request) {
  const address = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const last = tail ? tail.split(":") : [];
    while (groups.length + last.length < 8) groups.push("0");
    groups.push(...last);
  }
  return groups.slice(0, 4).join(":");
}

function text(status, message, headers) {
  return new Response(message, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}
