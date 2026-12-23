// Local static server for the prototype, with CORS so other origins can
// read the agent files the way the Open Agentic Web spec requires. Also a
// read-only RPC proxy for local testing where the browser cannot reach the
// public RPCs directly; it only forwards POST bodies to the three chain
// RPCs below. Production static hosting does not need it (RPCs send CORS).
// Usage: node server.mjs [port]   (default 8080)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.argv[2] || 8080);
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml" };
const RPC_PROXY = {
  "/rpc-proxy/qms": "https://rpc.testnet.qms.finance",
  "/rpc-proxy/ethereum": "https://ethereum-rpc.publicnode.com",
  "/rpc-proxy/bsc": "https://bsc-dataseed.binance.org",
};

createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST",
      "access-control-allow-headers": "content-type",
    });
    res.end();
    return;
  }
  try {
    let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (RPC_PROXY[path]) {
      if (req.method !== "POST") throw new Error("proxy is read-only POST");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const upstream = await fetch(RPC_PROXY[path], {
        method: "POST", headers: { "content-type": "application/json" },
        body: Buffer.concat(chunks),
      });
      res.writeHead(upstream.status, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      });
      res.end(await upstream.text());
      return;
    }
    if (path === "/") path = "/index.html";
    const file = join(root, normalize(path).replace(/^(\.\.[/\\])+/, ""));
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": types[extname(file)] || "application/octet-stream",
      "access-control-allow-origin": "*",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "access-control-allow-origin": "*" });
    res.end("not found");
  }
}).listen(port, () => console.log(`Sentinel Web prototype at http://localhost:${port}/`));
