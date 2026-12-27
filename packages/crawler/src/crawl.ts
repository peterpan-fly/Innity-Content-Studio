import robotsParser from "robots-parser";
import { CrawlError, safeFetch, USER_AGENT, type FetchLimits } from "./fetch.ts";
import { readLook, type Look } from "./look.ts";
import { linksIn, pageLink, parseHtml, readPage, type Page } from "./page.ts";

export interface CrawlOptions extends Partial<FetchLimits> {
  maxPages?: number;
  /** The whole crawl stops here and keeps what it has. */
  totalMs?: number;
  onPage?: (read: number) => void | Promise<void>;
}
export interface Crawl {
  /** Where the website really lives, after redirects. */
  website: string;
  pages: Page[];
  look: Look;
  /** Pages the site's robots.txt asked us not to read. */
  disallowed: number;
}
const site = (url: string) => new URL(url).host.replace(/^www\./, "");
/** Pages that describe the brand come before the archive. */
const worth = (url: string) => {
  const path = new URL(url).pathname.toLowerCase();
  return (/product|shop|range|service|collection/.test(path) ? 3 : 0) + (/about|story|why|benefit|faq|how/.test(path) ? 3 : 0) - (/blog|news|press|career|privacy|terms|policy|\d{4}\/\d{2}/.test(path) ? 3 : 0) - path.split("/").filter(Boolean).length;
};

/** Reads a public website the way its robots.txt allows, from the home page outwards (BRAND-01). */
export async function crawl(website: string, options: CrawlOptions = {}): Promise<Crawl> {
  const { maxPages = 50, totalMs = 180_000, onPage, ...limits } = options;
  const until = Date.now() + totalMs;
  const get = (url: string) => safeFetch(url, limits);

  const rulesFor = async (origin: string) => {
    const address = `${origin}/robots.txt`;
    // No file means everything is allowed. A server error means the site can't say, so nothing is read.
    const file = await get(address).catch((e: Error) => (e instanceof CrawlError ? Promise.reject(e) : null));
    if (!file) throw new CrawlError(`${new URL(origin).hostname} couldn't be reached. Check the website address.`);
    if (file.status >= 500) throw new CrawlError(`${new URL(origin).hostname} has a problem at the moment. Try again later.`);
    return robotsParser(address, file.status === 200 && !/html/i.test(file.type) ? file.body : "");
  };

  const start = new URL(website).href;
  const byOrigin = new Map<string, ReturnType<typeof robotsParser>>();
  const allowed = async (url: string) => {
    const { origin } = new URL(url);
    if (!byOrigin.has(origin)) byOrigin.set(origin, await rulesFor(origin));
    return byOrigin.get(origin)!.isAllowed(url, USER_AGENT) !== false;
  };
  if (!(await allowed(start))) throw new CrawlError("This website's robots.txt asks not to be read, so it was left alone.");
  const first = await get(start);
  if (first.status >= 400) throw new CrawlError(`The website answered with an error (${first.status}). Check the address.`);
  if (!/html/i.test(first.type)) throw new CrawlError("That address isn't a web page.");
  if (!(await allowed(first.url))) throw new CrawlError("This website's robots.txt asks not to be read, so it was left alone.");
  const home = site(first.url);
  const robots = byOrigin.get(new URL(first.url).origin)!;
  const pause = Math.min(5, robots.getCrawlDelay(USER_AGENT) ?? 0.15) * 1000;

  const queue = new Set<string>();
  const seen = new Set<string>([start, pageLink(first.url, first.url) ?? first.url]);
  const add = (urls: string[]) => urls.forEach((u) => { if (site(u) === home && !seen.has(u) && queue.size < 2000) { seen.add(u); queue.add(u); } });
  const pages: Page[] = [];
  const texts = new Set<string>();
  const keep = async (html: ReturnType<typeof parseHtml>, url: string) => {
    const page = readPage(html, url);
    add(linksIn(html, url));
    if (!page.text || texts.has(page.text)) return;
    texts.add(page.text);
    pages.push(page);
    await onPage?.(pages.length);
  };

  const root = parseHtml(first.body);
  await keep(root, first.url);
  for (const map of (robots.getSitemaps().length ? robots.getSitemaps() : [new URL("/sitemap.xml", first.url).href]).slice(0, 3))
    add(await sitemap(map, get, home).catch(() => []));

  let disallowed = 0;
  let tried = 0;
  while (pages.length < maxPages && queue.size && tried < maxPages * 2 && Date.now() < until) {
    const url = [...queue].sort((a, b) => worth(b) - worth(a))[0]!;
    queue.delete(url);
    if (!(await allowed(url).catch(() => false))) {
      disallowed++;
      continue;
    }
    tried++;
    await new Promise((r) => setTimeout(r, pause));
    // One broken page never stops the rest.
    const answer = await get(url).catch(() => null);
    if (!answer || answer.status !== 200 || !/html/i.test(answer.type) || site(answer.url) !== home || !(await allowed(answer.url).catch(() => false))) continue;
    await keep(parseHtml(answer.body), answer.url);
  }
  return { website: first.url, pages, look: readLook(root, await stylesOf(root, first.url, get), first.url), disallowed };
}

async function sitemap(url: string, get: (url: string) => Promise<{ status: number; body: string }>, home: string, depth = 0): Promise<string[]> {
  if (site(url) !== home) return [];
  const file = await get(url);
  if (file.status !== 200) return [];
  const found = [...file.body.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1]!.replaceAll("&amp;", "&"));
  if (!/<sitemapindex/i.test(file.body)) return found.flatMap((f) => pageLink(f, url) ?? []);
  if (depth) return [];
  return (await Promise.all(found.slice(0, 5).map((f) => sitemap(f, get, home, 1).catch(() => [])))).flat();
}

async function stylesOf(root: ReturnType<typeof parseHtml>, pageUrl: string, get: (url: string) => Promise<{ status: number; body: string }>) {
  const linked = root.querySelectorAll("link[rel~=stylesheet][href]").map((l) => l.getAttribute("href")!).slice(0, 10);
  const sheets = await Promise.all(linked.map(async (href) => {
    const sheet = await get(new URL(href, pageUrl).href);
    return sheet.status === 200 ? sheet.body : "";
  }).map((p) => p.catch(() => "")));
  return [...sheets, ...root.querySelectorAll("style").map((s) => s.text)].join("\n");
}
