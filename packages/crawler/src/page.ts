import { parse, NodeType, type HTMLElement, type Node } from "node-html-parser";

export interface Page {
  url: string;
  title: string;
  description: string;
  language: string;
  /** What a visitor reads, one block on each line. Untrusted (INV-8). */
  text: string;
}

const HIDDEN = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "IFRAME", "HEAD", "SELECT"]);
const BLOCK = new Set(["P", "DIV", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "NAV", "ASIDE", "TR", "TD", "TH", "TABLE", "BR", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD", "BUTTON", "LABEL", "FORM", "DETAILS", "SUMMARY"]);

export const parseHtml = (html: string) => parse(html, { comment: false });

/** Collapses spacing and curly quotes, so a quotation can be compared with the page it came from. */
export const plain = (text: string) => text.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

function visibleText(root: Node): string {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === NodeType.TEXT_NODE) return void (out += node.text.replace(/\s+/g, " "));
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag && (HIDDEN.has(tag) || el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true" || /display\s*:\s*none/i.test(el.getAttribute("style") ?? ""))) return;
    if (tag && BLOCK.has(tag)) out += "\n";
    for (const child of node.childNodes) walk(child);
    if (tag && BLOCK.has(tag)) out += "\n";
  };
  walk(root);
  return out.split("\n").map((l) => l.replace(/ +/g, " ").trim()).filter(Boolean).join("\n");
}

export function readPage(root: HTMLElement, url: string): Page {
  const meta = (name: string) => root.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? root.querySelector(`meta[property="${name}"]`)?.getAttribute("content") ?? "";
  return {
    url,
    title: plain(root.querySelector("title")?.text ?? meta("og:title")),
    description: plain(meta("description") || meta("og:description")),
    language: root.querySelector("html")?.getAttribute("lang") ?? "",
    text: visibleText(root.querySelector("body") ?? root),
  };
}

const FILE = /\.(?:jpe?g|png|gif|webp|svg|ico|pdf|zip|mp4|mp3|docx?|xlsx?|pptx?|css|js|json|xml|woff2?)$/i;
const PRIVATE = /\/(?:cart|checkout|login|log-in|signin|sign-in|account|my-account|wp-admin|wp-json|admin|search|feed|tag|author)(?:\/|$)/i;

/** The link without tracking and anchors, or null when it isn't worth reading. */
export function pageLink(href: string, base: string): string | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || FILE.test(url.pathname) || PRIVATE.test(url.pathname)) return null;
  url.hash = "";
  url.search = "";
  return url.href;
}
export const linksIn = (root: HTMLElement, base: string) =>
  root.querySelectorAll("a[href]").flatMap((a) => (/\bnofollow\b/i.test(a.getAttribute("rel") ?? "") ? [] : (pageLink(a.getAttribute("href")!, base) ?? [])));
