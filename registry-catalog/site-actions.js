// Site actions Registry Catalog offers to agents. All read-only: listing
// agents and stats moves no funds. Paying for a call happens in the registry.
import { fetchCatalog, fetchCatalogBrowser, searchAgents, REGISTRY_BASE } from "./catalog-core.js";

let lastCatalog = null;
const inBrowser = typeof document !== "undefined";

async function loadCatalog() {
  lastCatalog = inBrowser ? await fetchCatalogBrowser() : await fetchCatalog();
  return lastCatalog;
}

export async function executeSiteAction(name, args = {}) {
  if (name === "website_list_agents" || name === "list_agents") {
    const catalog = await loadCatalog();
    const agents = searchAgents(catalog.agents, args.query || "");
    return { ok: true, count: agents.length, agents, receipt: catalog.receipt, via: catalog.via || "direct" };
  }
  if (name === "website_get_registry_stats" || name === "get_registry_stats") {
    const catalog = await loadCatalog();
    return { ok: true, stats: catalog.stats, receipt: catalog.receipt, via: catalog.via || "direct" };
  }
  if (name === "website_get_catalog_state" || name === "get_catalog_state") {
    return {
      ok: true, site: "QMS Agent Registry Catalog",
      purpose: "List the agents other teams and machines can pay per call in the QMS Agent Registry, with live stats.",
      registry: REGISTRY_BASE, readOnly: true, paysHere: false,
      lastCatalog: lastCatalog && { agents: lastCatalog.agents.length, stats: lastCatalog.stats, receipt: lastCatalog.receipt },
    };
  }
  return { ok: false, reason: `Unknown action ${name}` };
}

export class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "list_agents",
      description: "List agents in the QMS Agent Registry from its public API, optionally filtered by a query word. Returns name, description, price in QMS per call, provider and availability, with a read receipt.",
      effect: "read",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: { query: { type: "string", description: "Optional filter word, e.g. vault or quote." } },
      },
      execute: args => executeSiteAction("list_agents", args),
    });
    actions.register({
      name: "get_registry_stats",
      description: "Read live QMS Agent Registry stats: transactions, volume in QMS, buyers, sellers, agents listed, with a read receipt.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      execute: () => executeSiteAction("get_registry_stats"),
    });
    actions.register({
      name: "get_catalog_state",
      description: "Read what this catalog site offers and the last catalog read in this tab.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      execute: () => executeSiteAction("get_catalog_state"),
    });
  }
}
