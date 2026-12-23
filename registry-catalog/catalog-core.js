// Registry Catalog core: reads the public QMS Agent Registry API.
// Read-only. This site never pays, signs, or holds an API key; buying a call
// happens in the registry itself.
export const REGISTRY_BASE = "https://qms-agent-registry.bonyonkar.workers.dev";
export const SENTINEL_PARTNER = {
  label: "Sentinel Web",
  origin: "https://sentinel-vault-check.bonyonkar.workers.dev",
  networkUrl: "https://sentinel-vault-check.bonyonkar.workers.dev/sentinel",
  actionsModule: "https://sentinel-vault-check.bonyonkar.workers.dev/site-actions.js",
};

const str = v => (typeof v === "string" ? v : "");

export function normalizeAgents(data) {
  if (!data || data.ok !== true || !Array.isArray(data.agents)) {
    throw new Error("Registry /api/agents did not return an agent list.");
  }
  return data.agents.map(a => ({
    id: str(a.id), name: str(a.name), tagline: str(a.tagline),
    description: str(a.description), inputLabel: str(a.inputLabel),
    priceQms: str(a.priceQms), provider: str(a.provider),
    available: a.available === true,
    unavailableReason: a.unavailableReason ?? null,
  })).filter(a => a.id && a.name);
}

export function normalizeStats(data) {
  if (!data || data.ok !== true) throw new Error("Registry /api/stats did not return stats.");
  return {
    transactions: Number(data.transactions) || 0,
    volumeQms: str(data.volumeQms),
    buyers: Number(data.buyers) || 0,
    sellers: Number(data.sellers) || 0,
    agentsListed: Number(data.agentsListed) || 0,
    asOf: str(data.asOf),
  };
}

export function searchAgents(agents, query = "") {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return agents;
  return agents.filter(a =>
    [a.id, a.name, a.tagline, a.description, a.provider]
      .join(" ").toLowerCase().includes(q));
}

async function getJson(fetchFn, url) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}.`);
  return res.json();
}

// fetchCatalog({fetchFn, base}) -> {agents, stats, receipt}
// base lets the local server proxy stand in when the registry API sends no
// CORS header (true today: checked 23 Dec 2026, no Access-Control-Allow-Origin,
// so a browser on another origin cannot read it directly).
export async function fetchCatalog({ fetchFn = fetch, base = REGISTRY_BASE } = {}) {
  const [agentsData, statsData] = await Promise.all([
    getJson(fetchFn, `${base}/api/agents`),
    getJson(fetchFn, `${base}/api/stats`),
  ]);
  return {
    agents: normalizeAgents(agentsData),
    stats: normalizeStats(statsData),
    chain: agentsData.chain ?? null,
    receipt: {
      readAt: new Date().toISOString(),
      sources: [`${base}/api/agents`, `${base}/api/stats`],
      registry: REGISTRY_BASE,
    },
  };
}

// Browser path: try the registry directly first; if the browser blocks it
// (no CORS header), fall back to this site's local proxy and say so.
export async function fetchCatalogBrowser({ fetchFn = fetch } = {}) {
  try {
    const out = await fetchCatalog({ fetchFn });
    return { ...out, via: "direct" };
  } catch (directError) {
    try {
      // Absolute to this module's origin: when Sentinel's page imports this
      // catalog module cross-origin, a relative path would hit Sentinel.
      const proxyBase = new URL("/registry-proxy", import.meta.url).href.replace(/\/$/, "");
      const out = await fetchCatalog({ fetchFn, base: proxyBase });
      return { ...out, via: "local proxy (registry API sends no CORS header yet)" };
    } catch {
      throw new Error(
        `Could not read the registry API (${directError.message}). ` +
        `The registry API currently sends no CORS header, so browsers on other ` +
        `origins cannot read it directly; the local proxy is also unavailable. ` +
        `Open ${REGISTRY_BASE} to see the agents there.`);
    }
  }
}
