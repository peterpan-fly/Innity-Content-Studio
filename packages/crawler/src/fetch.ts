import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import ipaddr from "ipaddr.js";

/** A problem worth showing to the person who asked for the crawl, in plain English. */
export class CrawlError extends Error {}

export interface FetchLimits {
  maxBytes: number;
  maxRedirects: number;
  timeoutMs: number;
  /** For tests only: `host:port` pairs that may be on this machine. */
  allowPrivate?: readonly string[];
}
export const FETCH_LIMITS: FetchLimits = { maxBytes: 3_000_000, maxRedirects: 5, timeoutMs: 12_000 };
export const USER_AGENT = "InnityContentStudio/1.0";

/** True only for addresses on the public internet. Everything else is refused (NFR-05). */
export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address.replace(/^\[|\]$/g, "")).range() === "unicast";
  } catch {
    return false;
  }
}

/** Checks the address that is really connected to, so a name can't change its answer after the check. */
export const publicLookup: LookupFunction = (hostname, options, done) =>
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "", 4);
    if (!found.length || found.some((a) => !isPublicAddress(a.address))) return done(new CrawlError(`${hostname} isn't a public website address.`), "", 4);
    if (options.all) return (done as (e: null, a: typeof found) => void)(null, found);
    done(null, found[0]!.address, found[0]!.family);
  });

export function checkUrl(url: URL, limits: FetchLimits): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new CrawlError("Only web addresses can be read.");
  if (url.username || url.password) throw new CrawlError("A web address with a password in it can't be read.");
  if (limits.allowPrivate?.includes(url.host)) return true;
  if (url.port) throw new CrawlError("Only websites on the standard web ports can be read.");
  const bare = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(bare) && !isPublicAddress(bare)) throw new CrawlError(`${url.hostname} isn't a public website address.`);
  return false;
}

export interface Fetched {
  /** The address after any redirects. */
  url: string;
  status: number;
  type: string;
  body: string;
}

/** Reads one text file from the public web, with limits on size, redirects and time (NFR-05). */
export async function safeFetch(address: string, over: Partial<FetchLimits> = {}): Promise<Fetched> {
  const limits = { ...FETCH_LIMITS, ...over };
  const signal = AbortSignal.timeout(limits.timeoutMs);
  let url = new URL(address);
  for (let hop = 0; hop <= limits.maxRedirects; hop++) {
    const local = checkUrl(url, limits);
    const answer = await once(url, local, limits.maxBytes, signal);
    if (!answer.location) return { url: url.href, ...answer };
    url = new URL(answer.location, url);
  }
  throw new CrawlError(`${new URL(address).hostname} redirects too many times.`);
}

function once(url: URL, local: boolean, maxBytes: number, signal: AbortSignal) {
  return new Promise<{ status: number; type: string; body: string; location?: string }>((resolve, reject) => {
    const fail = (e: Error) => reject(signal.aborted ? new CrawlError(`${url.hostname} took too long to answer.`) : e);
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      { signal, lookup: local ? undefined : publicLookup, agent: false, headers: { "user-agent": USER_AGENT, accept: "text/html,text/css,application/xml;q=0.9,*/*;q=0.5", "accept-encoding": "gzip, br, deflate" } },
      (res) => {
        const status = res.statusCode ?? 0;
        const type = res.headers["content-type"] ?? "";
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return resolve({ status, type, body: "", location: res.headers.location });
        }
        const encoding = res.headers["content-encoding"];
        const unpack = encoding === "gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : encoding === "deflate" ? createInflate() : null;
        const stream = unpack ? res.pipe(unpack) : res;
        const parts: Buffer[] = [];
        let size = 0;
        // Counted after unpacking, so a small file can't unfold into a huge one.
        stream.on("data", (part: Buffer) => {
          size += part.length;
          if (size > maxBytes) {
            fail(new CrawlError(`${url.pathname} is too large to read.`));
            res.destroy();
            unpack?.destroy();
          } else parts.push(part);
        });
        stream.on("end", () => resolve({ status, type, body: decode(Buffer.concat(parts), type) }));
        stream.on("error", fail);
        res.on("error", fail);
      },
    );
    request.on("error", fail);
    request.end();
  });
}

function decode(bytes: Buffer, type: string) {
  const named = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? bytes.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(named ?? "utf-8").decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}
