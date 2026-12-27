import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../fixtures/site/", import.meta.url));
/** Serves the made-up brand site in fixtures/site, and a few awkward addresses. */
export async function startFixtureSite(port = 0) {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url!, "http://x").pathname;
    asked.push(path);
    if (path === "/loop") return void res.writeHead(302, { location: "/loop" }).end();
    if (path === "/inside") return void res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
    if (path === "/huge") return void res.writeHead(200, { "content-type": "text/html" }).end("x".repeat(200_000));
    if (path === "/slow") return;
    const name = path === "/" ? "index.html" : /\.\w+$/.test(path) ? path.slice(1) : `${path.slice(1).split("/")[0]}.html`;
    if (!/^[\w.-]+$/.test(name) || !existsSync(root + name)) return void res.writeHead(404, { "content-type": "text/html" }).end("Not found");
    res.writeHead(200, { "content-type": name.endsWith("css") ? "text/css" : name.endsWith("txt") ? "text/plain" : "text/html; charset=utf-8" }).end(readFileSync(root + name));
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { host, url: `http://${host}`, asked, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
