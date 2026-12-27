import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { crawl, isPublicAddress, safeFetch } from "@ics/crawler";
import { contrast, themeFrom } from "@ics/schemas";
import { startFixtureSite } from "./fixture-site.ts";

let site: Awaited<ReturnType<typeof startFixtureSite>>;
const here = () => ({ allowPrivate: [site.host] });
beforeAll(async () => { site = await startFixtureSite(); });
afterAll(() => site.close());

describe("BRAND-01 reading a website", () => {
  test("the fixture site gives the expected pages, colour, font and logo", async () => {
    const seen: number[] = [];
    const r = await crawl(site.url, { ...here(), onPage: (n) => void seen.push(n) });
    expect(r.pages.map((p) => new URL(p.url).pathname).sort()).toEqual(["/", "/about", "/products"]);
    expect(seen).toEqual([1, 2, 3]);
    expect(r.look).toMatchObject({ main: "#7a2e1d", accent: "#f2b632", headingFont: "Bricolage Grotesque", logoUrl: `${site.url}/kopi-lintang.svg`, button: { background: "#7a2e1d", color: "#ffffff", radius: "24px" } });
    const text = r.pages.map((p) => p.text).join("\n");
    expect(text).toContain("Ten drip bags for RM 28.");
    expect(text).not.toMatch(/script text|Hidden words/);
  });
  test("it leaves alone what robots.txt disallows", async () => {
    const r = await crawl(site.url, here());
    expect(r.disallowed).toBe(1);
    expect(site.asked.some((p) => p.startsWith("/staff"))).toBe(false);
  });
  test("it stops at the page limit", async () => {
    expect((await crawl(site.url, { ...here(), maxPages: 2 })).pages).toHaveLength(2);
  });
  test("page colours stay readable for any brand colour", () => {
    for (const main of ["#7a2e1d", "#ffd400", "#00b3a4", "#ff5a5f", "#123456", "#9be15d"]) {
      const t = themeFrom({ main, accent: null })!;
      expect(contrast(t.deep, t.tint), main).toBeGreaterThanOrEqual(7);
      expect(contrast(t.onMain, t.main), main).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("NFR-05 the crawler can't be turned on private systems", () => {
  test.each(["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "[::1]"])("%s is refused", (a) => expect(isPublicAddress(a)).toBe(false));
  test.each(["8.8.8.8", "2606:4700:4700::1111"])("%s is allowed", (a) => expect(isPublicAddress(a)).toBe(true));
  test.each(["http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://localhost/", "http://[::1]/"])("%s can't be read", async (u) => {
    await expect(safeFetch(u)).rejects.toThrow(/public website address/);
  });
  test("other ports, other protocols and passwords are refused", async () => {
    await expect(safeFetch("http://example.com:5432/")).rejects.toThrow(/standard web ports/);
    await expect(safeFetch("file:///etc/passwd")).rejects.toThrow(/web addresses/);
    await expect(safeFetch("http://a:b@example.com/")).rejects.toThrow(/password/);
  });
  test("a redirect to a private address is refused", async () => {
    await expect(safeFetch(`${site.url}/inside`, here())).rejects.toThrow(/public website address/);
  });
  test("redirects, size and time are limited", async () => {
    await expect(safeFetch(`${site.url}/loop`, here())).rejects.toThrow(/too many times/);
    await expect(safeFetch(`${site.url}/huge`, { ...here(), maxBytes: 100_000 })).rejects.toThrow(/too large/);
    await expect(safeFetch(`${site.url}/slow`, { ...here(), timeoutMs: 200 })).rejects.toThrow(/too long/);
  });
});
