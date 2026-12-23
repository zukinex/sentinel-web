// Tests for Registry Catalog + partner link with Sentinel Web.
// Live tests read the real registry API and real chains; need network.
// Usage: node test.mjs   (partner file tests need both local servers:
//   sentinel-web: node server.mjs 8080 ; this folder: node server.mjs 8081)
import assert from "node:assert";
import { readFile } from "node:fs/promises";
import { normalizeAgents, normalizeStats, searchAgents, fetchCatalog, fetchCatalogBrowser } from "./catalog-core.js";
import { executeSiteAction } from "./site-actions.js";
import { runAgentTurn } from "./agent-runtime.js";
import { callPartnerWithConsent } from "./partner.js";

let pass = 0, fail = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log(`PASS ${name}`); }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
};

// --- unit: normalization + failure paths ---
await t("normalizeAgents rejects bad payloads", () => {
  assert.throws(() => normalizeAgents({ ok: false }), /did not return/);
  assert.throws(() => normalizeAgents(null), /did not return/);
  assert.throws(() => normalizeStats({}), /did not return/);
});
await t("searchAgents filters and empty query lists all", () => {
  const agents = normalizeAgents({ ok: true, agents: [
    { id: "a", name: "Vault Guard", tagline: "x", description: "", priceQms: "0.2", provider: "p", available: true },
    { id: "b", name: "Quote", tagline: "y", description: "", priceQms: "0.2", provider: "p", available: true },
  ] });
  assert.equal(searchAgents(agents, "").length, 2);
  assert.equal(searchAgents(agents, "vault")[0].id, "a");
  assert.equal(searchAgents(agents, "zzz").length, 0);
});
await t("fetchCatalogBrowser explains CORS failure honestly", async () => {
  const blocked = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(() => fetchCatalogBrowser({ fetchFn: blocked }), /no CORS header/);
});
await t("consent decline contacts nothing", async () => {
  let contacted = false;
  const out = await callPartnerWithConsent({
    askConsent: async () => false,
    contact: async () => { contacted = true; return { ok: true }; },
  });
  assert.equal(contacted, false);
  assert.equal(out.declined, true);
});
await t("consent allow contacts partner once", async () => {
  let calls = 0;
  const out = await callPartnerWithConsent({
    askConsent: async () => true,
    contact: async () => { calls++; return { ok: true, answer: 1 }; },
  });
  assert.equal(calls, 1); assert.equal(out.answer, 1);
});
await t("unknown action refused", async () => {
  const out = await executeSiteAction("pay_everything", {});
  assert.equal(out.ok, false);
});

// --- unit: published files agree, partner declared both ways ---
await t("catalog manifest + network consistent, partner Sentinel declared", async () => {
  const manifest = JSON.parse(await readFile(new URL("./agent-manifest.json", import.meta.url)));
  const network = JSON.parse(await readFile(new URL("./catalog.network.json", import.meta.url)));
  const entry = manifest.networks[0];
  assert.equal(entry.name, "catalog");
  const front = network.tools.find(x => x.name === entry.front_man);
  assert.ok(front?.instructions);
  assert.ok(front.tools.includes("https://sentinel-vault-check.bonyonkar.workers.dev/sentinel"), "partner URL in front tools");
  assert.equal(network.link_labels["https://sentinel-vault-check.bonyonkar.workers.dev/sentinel"], "Sentinel Web");
  assert.deepEqual(manifest.allowed_peers, ["https://sentinel-vault-check.bonyonkar.workers.dev"]);
  assert.equal(manifest.peer_policy.mode, "closed");
});
await t("sentinel manifest + network declare catalog partner back", async () => {
  const manifest = JSON.parse(await readFile(new URL("../sentinel-web/agent-manifest.json", import.meta.url)));
  const network = JSON.parse(await readFile(new URL("../sentinel-web/sentinel.network.json", import.meta.url)));
  assert.deepEqual(manifest.allowed_peers, ["https://qms-registry-catalog.bonyonkar.workers.dev"]);
  const front = network.tools.find(x => x.name === "sentinel_concierge");
  assert.ok(front.tools.includes("https://qms-registry-catalog.bonyonkar.workers.dev/catalog"));
  assert.equal(network.link_labels["https://qms-registry-catalog.bonyonkar.workers.dev/catalog"], "QMS Agent Registry Catalog");
});

// --- unit: agent runtime scripted ---
await t("agent turn: scripted model lists agents, then answers", async () => {
  let calls = 0;
  const scripted = async () => {
    calls++;
    const message = calls === 1
      ? { role: "assistant", content: null, tool_calls: [{
          id: "c1", type: "function",
          function: { name: "website_get_catalog_state", arguments: "{}" } }] }
      : { role: "assistant", content: "The catalog is read-only." };
    return { ok: true, json: async () => ({ choices: [{ message }] }) };
  };
  const out = await runAgentTurn({
    instructions: "You are the catalog keeper.", userText: "What do you do?",
    apiKey: "test-key", fetchFn: scripted, executeTool: executeSiteAction,
  });
  assert.equal(out.toolCalls[0].name, "website_get_catalog_state");
  assert.match(out.text, /read-only/);
});
await t("agent turn without key refuses clearly", async () => {
  await assert.rejects(
    () => runAgentTurn({ instructions: "x", userText: "hi", apiKey: "", executeTool: executeSiteAction }),
    /works free without a key/);
});

// --- live: real registry API ---
await t("LIVE registry API lists agents + stats", async () => {
  const catalog = await fetchCatalog();
  console.log(`  agents=${catalog.agents.map(a => a.id).join(",")} tx=${catalog.stats.transactions} volume=${catalog.stats.volumeQms}`);
  assert.ok(catalog.agents.length >= 4);
  assert.ok(catalog.agents.every(a => a.priceQms === "0.2"));
  assert.ok(catalog.stats.transactions >= 23);
});
await t("LIVE list_agents action filters vault", async () => {
  const out = await executeSiteAction("list_agents", { query: "vault" });
  assert.ok(out.ok && out.count >= 1);
  assert.ok(out.agents.some(a => a.id === "noa-sentinel"));
});
await t("LIVE registry API sends no CORS header (known gap)", async () => {
  const res = await fetch("https://qms-agent-registry.bonyonkar.workers.dev/api/agents",
    { headers: { Origin: "http://localhost:8081" } });
  console.log(`  access-control-allow-origin=${res.headers.get("access-control-allow-origin")}`);
  // Not asserted either way: if the registry adds CORS later this stays green.
  assert.ok(res.ok);
});

// --- live: partner files over HTTP (both local servers must be running) ---
await t("LIVE partner files readable cross-origin both ways", async () => {
  for (const url of [
    "http://127.0.0.1:8080/agent-manifest.json",
    "http://127.0.0.1:8080/sentinel.network.json",
    "http://127.0.0.1:8080/site-actions.js",
    "http://localhost:8081/agent-manifest.json",
    "http://localhost:8081/catalog.network.json",
    "http://localhost:8081/site-actions.js",
  ]) {
    const res = await fetch(url, { headers: { Origin: "https://caller.example" } });
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get("access-control-allow-origin"), "*", url);
  }
});
await t("LIVE catalog proxy serves registry API", async () => {
  const res = await fetch("http://localhost:8081/registry-proxy/api/stats");
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.ok(data.transactions >= 23);
});
await t("LIVE partner action code: sentinel check via its module", async () => {
  // Node cannot dynamic-import http modules; import the same file the
  // browser would load from Sentinel's origin and run its read action.
  const sentinel = await import("../sentinel-web/site-actions.js");
  const out = await sentinel.executeSiteAction("check_vault",
    { chain: "qms", address: "0x142290C42B273d657D71798e9522dFc72fF5dE5C" });
  assert.equal(out.security.score, 85);
  assert.equal(out.quantum.score, 85);
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
