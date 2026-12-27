import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { analyseSite, createModel, ModelError } from "./index.ts";
import { z } from "zod";

/** Speaks the provider's streaming protocol, so the real client is tested without a key or a bill. */
let reply = { text: '{"line":"Hello"}', stop: "end_turn", status: 200 };
let asked: { headers: Record<string, unknown>; body: Record<string, never> }[] = [];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    asked.push({ headers: req.headers, body: JSON.parse(body) });
    if (reply.status !== 200) return void res.writeHead(reply.status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify({ type: "error", error: { type: "x", message: "no" } }));
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send("message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 10_000 } } });
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text: reply.text } });
    send("content_block_stop", { index: 0 });
    send("message_delta", { delta: { stop_reason: reply.stop, stop_sequence: null }, usage: { output_tokens: 500 } });
    send("message_stop", {});
    res.end();
  });
});
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
});
afterEach(() => { asked = []; reply = { text: '{"line":"Hello"}', stop: "end_turn", status: 200 }; });
afterAll(() => { vi.unstubAllEnvs(); server.close(); });

const ask = (model = createModel({ provider: "anthropic", model: "claude-opus-5-6" })) =>
  model.ask({ prompt: { id: "p", version: 2, system: "Write." }, shared: { name: "Kopi" }, input: { say: "</request_data>" }, schema: z.object({ line: z.string() }), effort: "medium" });

describe("the Claude client", () => {
  test("AGENT-01, AGENT-02: it sends a typed request and records what was used", async () => {
    const { output, made } = await ask();
    expect(output).toEqual({ line: "Hello" });
    expect(made).toMatchObject({ prompt: "p@2", model: "claude-opus-5-6", inputTokens: 11_000, outputTokens: 500 });
    expect(made.costUsd).toBeCloseTo(0.016, 5);
    expect(asked[0]!.body).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", output_config: { effort: "medium", format: { type: "json_schema" } } });
    expect(JSON.stringify(asked[0]!.body)).not.toMatch(/temperature|tool_choice/);
  });
  test("a refusal, a cut-off answer and a broken answer all count as nothing", async () => {
    reply.stop = "refusal";
    await expect(ask()).rejects.toMatchObject({ kind: "refused" });
    reply = { ...reply, stop: "max_tokens", text: '{"line":"He' };
    await expect(ask()).rejects.toMatchObject({ kind: "unusable" });
    reply = { ...reply, stop: "end_turn", text: '{"other":1}' };
    await expect(ask()).rejects.toMatchObject({ kind: "unusable" });
  });
  test("a wrong key is a setup problem, in plain words", async () => {
    reply.status = 401;
    await expect(ask()).rejects.toMatchObject({ kind: "setup", message: expect.stringMatching(/platform admin/) });
  });
  test("a long website says how much of it was read", async () => {
    const model = { ask: async () => ({ output: {}, made: {} }) } as never;
    const pages = Array.from({ length: 30 }, (_, i) => ({ url: `https://x.example/${i}`, title: "", description: "", text: "a".repeat(20_000) }));
    expect((await analyseSite(model, { name: "x", website: "https://x.example" }, pages)).read).toBe(15);
  });
  test("Bedrock requests go to the region in the settings, without the direct-only options", async () => {
    for (const [k, v] of Object.entries({ AWS_ACCESS_KEY_ID: "a", AWS_SECRET_ACCESS_KEY: "b" })) vi.stubEnv(k, v);
    const seen: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => (seen.push({ url: String(url), body: String(init.body) }), new Response("{}", { status: 403 })));
    await expect(ask(createModel({ provider: "bedrock", region: "ap-southeast-5", model: "global.anthropic.claude-opus-5-6" }))).rejects.toBeInstanceOf(ModelError);
    vi.unstubAllGlobals();
    expect(seen[0]!.url).toContain("bedrock-runtime.ap-southeast-5.amazonaws.com");
    expect(seen[0]!.url).toContain("claude-opus-5-6");
    expect(seen[0]!.body).not.toContain("fallbacks");
  });
});
