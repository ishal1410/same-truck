// The real worker with a scripted stand-in for the AI binding. Only the tests use this file.
import worker, { Allowance as RealAllowance } from "../index.mjs";

export class Allowance extends RealAllowance {
  ringAlarm() {
    this.alarm();
    return this.sql.exec("SELECT DISTINCT day FROM used").toArray().map((row) => row.day);
  }
}

let script = []; // one entry per AI.run call: { error }, { chunks: [string] }, the same with stall (the stream never ends), or { silent } (no stream ever comes); wait and pause are milliseconds before the first chunk and after it
let calls = [];

const AI = {
  async run(...args) {
    calls.push(args);
    const step = script.shift() ?? { error: "3040: Capacity temporarily exceeded, please try again." };
    if (step.error) throw new Error(step.error);
    if (step.silent) return new Promise(() => {});
    const encoder = new TextEncoder();
    return new ReadableStream({
      async start(controller) {
        for (const [i, chunk] of step.chunks.entries()) {
          const ms = [step.wait, step.pause][i];
          if (ms) await new Promise((done) => { setTimeout(done, ms); });
          controller.enqueue(encoder.encode(chunk));
        }
        if (!step.stall) controller.close();
      },
    });
  },
};

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const allowance = env.ALLOWANCE.get(env.ALLOWANCE.idFromName("all"));
    if (pathname === "/test/script") {
      script = await request.json();
      calls = [];
      return new Response("ok");
    }
    if (pathname === "/test/calls") return Response.json(calls);
    if (pathname === "/test/take") return new Response(await allowance.take(...await request.json()));
    if (pathname === "/test/settle") return new Response(await allowance.settle(...await request.json()) ?? "ok");
    if (pathname === "/test/alarm") return Response.json(await allowance.ringAlarm());
    const broken = { idFromName() { throw new Error("the storage is down"); } };
    return worker.fetch(request, { ...env, AI, ...(request.headers.get("X-Break") && { ALLOWANCE: broken }) }, ctx);
  },
};
