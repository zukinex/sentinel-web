// Local static server for the catalog prototype, with CORS, plus a read-only
// proxy for the registry API: the registry sends no CORS header today, so a
// browser on this origin cannot read it directly. The proxy only forwards
// GET /registry-proxy/api/agents and /registry-proxy/api/stats.
// Usage: node server.mjs [port]   (default 8081)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.argv[2] || 8081);
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml" };
const PROXY = {
  "/registry-proxy/api/agents": "https://qms-agent-registry.bonyonkar.workers.dev/api/agents",
  "/registry-proxy/api/stats": "https://qms-agent-registry.bonyonkar.workers.dev/api/stats",
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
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
    if (PROXY[path]) {
      if (req.method !== "GET") throw new Error("proxy is read-only");
      const upstream = await fetch(PROXY[path]);
      const body = await upstream.text();
      res.writeHead(upstream.status, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      });
      res.end(body);
      return;
    }
    const file = join(root, normalize(path === "/" ? "/index.html" : path).replace(/^(\.\.[/\\])+/, ""));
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
}).listen(port, () => console.log(`Registry Catalog prototype at http://localhost:${port}/`));
