import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

// Puts the whole studio, its engine and its sample data into one HTML file that needs no server.
const js = await build({ entryPoints: ["packages/studio-ui/src/prototype.tsx"], bundle: true, minify: true, write: false, format: "iife", target: "es2022", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, charset: "utf8" });
const css = (await Promise.all(["styles", "work", "products", "landing"].map((f) => readFile(`packages/studio-ui/src/${f}.css`, "utf8")))).join("\n");
export const FONTS = "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600;700&family=Poppins:wght@700&family=Baloo+2:wght@700&family=Outfit:wght@700&family=Jost:wght@600&family=Noto+Sans+SC:wght@400;700&display=swap";
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Innity Content Studio</title>
<meta name="claude:search" content="A clickable prototype of a marketing content studio with four sample brands. One admin dashboard covers approvals, workflow, operations and client management. An ads studio, a social post studio and a landing page studio let people click any text in a preview and edit it. A product studio keeps product details and listings for online stores, Malaysian marketplaces, Google Merchant Center and social shops. Results are simulated. It is a full app with a coloured sidebar for each brand.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="${FONTS}">
<style>${css}</style></head>
<body><div id="root"><div class="splash">Opening Content Studio…</div></div>
<script>${js.outputFiles[0]!.text.replaceAll("</script", "<\\/script")}</script></body></html>`;
await mkdir("dist", { recursive: true });
await writeFile("dist/prototype.html", html);
console.log(`dist/prototype.html, ${Math.round(html.length / 1024)} KB`);
