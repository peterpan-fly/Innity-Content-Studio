import http from "node:http";
import https from "node:https";
import { CrawlError, USER_AGENT, checkUrl, publicLookup, FETCH_LIMITS, type FetchLimits } from "./fetch.ts";

export interface Outgoing {
  method: "GET" | "POST" | "PUT";
  headers?: Record<string, string>;
  body?: string;
}
/**
 * Calls a client's own store. The address comes from a person, so it gets the same checks as a website
 * we read: public addresses only, checked at the moment of connecting. It carries keys, so it must be
 * https, and a redirect is refused rather than followed.
 */
export async function safeSend(address: string, req: Outgoing, over: Partial<FetchLimits> = {}): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  const limits = { ...FETCH_LIMITS, timeoutMs: 25_000, maxBytes: 8_000_000, ...over };
  const url = new URL(address);
  const local = checkUrl(url, limits);
  if (!local && url.protocol !== "https:") throw new CrawlError("An address that gets keys must start with https://.");
  const signal = AbortSignal.timeout(limits.timeoutMs);
  return new Promise((resolve, reject) => {
    const fail = (e: Error) => reject(signal.aborted ? new CrawlError(`${url.hostname} took too long to answer.`) : e instanceof CrawlError ? e : new CrawlError(`${url.hostname} couldn't be reached.`));
    const body = req.body === undefined ? undefined : Buffer.from(req.body);
    const out = (local && url.protocol === "http:" ? http : https).request(url, { method: req.method, signal, lookup: local ? undefined : publicLookup, agent: false, headers: { "user-agent": USER_AGENT, accept: "application/json", ...req.headers, ...(body && { "content-length": String(body.length) }) } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) { res.destroy(); return reject(new CrawlError(`${url.hostname} sends this request to another address. Use its main address.`)); }
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (p: Buffer) => {
        size += p.length;
        if (size > limits.maxBytes) { fail(new CrawlError(`${url.hostname} sent back too much at once.`)); res.destroy(); } else parts.push(p);
      });
      res.on("end", () => resolve({ status, body: Buffer.concat(parts).toString("utf8"), headers: res.headers }));
      res.on("error", fail);
    });
    out.on("error", fail);
    out.end(body);
  });
}
