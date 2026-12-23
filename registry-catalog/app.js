import { fetchCatalogBrowser, searchAgents, SENTINEL_PARTNER } from "./catalog-core.js";
import { executeSiteAction } from "./site-actions.js";
import { runAgentTurn } from "./agent-runtime.js";
import { callPartnerWithConsent, consentCard } from "./partner.js";

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let catalog = null;

function renderAgents() {
  const agents = searchAgents(catalog.agents, $("filter").value);
  $("agents").innerHTML = agents.length ? agents.map(a => `
    <article class="agent">
      <h3>${esc(a.name)}</h3>
      <p><strong>${esc(a.tagline)}</strong></p>
      <p>${esc(a.description)}</p>
      <p class="price">${esc(a.priceQms)} QMS / call</p>
      <p class="sub">Provider: ${esc(a.provider)}<br>
      Input: ${esc(a.inputLabel)}<br>
      ${a.available ? "Available" : `Unavailable${a.unavailableReason ? `: ${esc(a.unavailableReason)}` : ""}`}</p>
    </article>`).join("")
    : "<p>No agent matches that filter.</p>";
}

function renderStats() {
  const s = catalog.stats;
  $("stats").innerHTML = `
    <div><div class="num">${s.transactions}</div>paid calls</div>
    <div><div class="num">${esc(s.volumeQms)}</div>QMS volume</div>
    <div><div class="num">${s.buyers}</div>buyers</div>
    <div><div class="num">${s.agentsListed}</div>agents listed</div>`;
  $("receipt").textContent =
    `Read at ${catalog.receipt.readAt} from ${catalog.receipt.sources.join(" and ")} (via ${catalog.via}).`;
}

async function load() {
  $("status").textContent = "Reading the registry API…";
  try {
    catalog = await fetchCatalogBrowser();
    renderStats(); renderAgents();
    $("status").textContent = "Live from the registry API.";
  } catch (e) {
    $("status").textContent = e.message;
  }
}
$("refresh").addEventListener("click", load);
$("filter").addEventListener("input", () => catalog && renderAgents());
load();

// --- Partner call: Sentinel Web, only after the consent card ---
$("ask-sentinel").addEventListener("click", async () => {
  const chain = $("partner-chain").value;
  const address = $("partner-address").value.trim();
  const request = `Check vault ${address} on ${chain} before our team funds it.`;
  $("partner-status").textContent = "";
  $("partner-result").innerHTML = "";
  const out = await callPartnerWithConsent({
    askConsent: () => consentCard({ label: SENTINEL_PARTNER.label, origin: SENTINEL_PARTNER.origin, request }),
    contact: async () => {
      const mod = await import(SENTINEL_PARTNER.actionsModule);
      return mod.executeSiteAction("check_vault", { chain, address });
    },
  }).catch(e => ({ ok: false, reason: e.message }));
  if (out.declined) { $("partner-status").textContent = out.reason; return; }
  if (!out.ok) { $("partner-status").textContent = `Sentinel could not check: ${out.reason || "unknown error"}`; return; }
  $("partner-status").textContent = "Answer from Sentinel Web:";
  $("partner-result").innerHTML = `
    <p class="verdict">${esc(out.verdict)}</p>
    <p>Security <strong>${out.security.score}/100</strong> (${esc(out.security.grade)}) ·
    Post-quantum readiness <strong>${out.quantum.score}/100</strong><br>
    Type: ${esc(out.type)}${out.owners.length ? ` · Rule: ${out.threshold} of ${out.owners.length} signers` : ""}<br>
    Receipt: block ${out.receipt.blockNumber}, read at ${esc(out.receipt.readAt)} ·
    <a href="${esc(out.receipt.explorer)}" target="_blank" rel="noopener">verify on explorer</a></p>
    <p class="sub">${esc(out.disclaimer)}</p>`;
});

// --- Agent chat (BYOK) ---
let apiKey = "", instructions = null;
const history = [];
$("ns-apply").addEventListener("click", () => {
  apiKey = $("ns-key").value.trim();
  $("key-status").textContent = apiKey
    ? "Key saved for this tab only. It goes only to the model router."
    : "No key. The catalog above still works free.";
});
async function loadInstructions() {
  if (instructions) return instructions;
  const network = await (await fetch("./catalog.network.json")).json();
  instructions = network.tools.find(t => t.name === "catalog_concierge").instructions;
  return instructions;
}
function chatLine(cls, text) {
  const div = document.createElement("div");
  div.className = cls; div.textContent = text;
  $("chat-log").appendChild(div);
  return div;
}
async function sendChat() {
  const text = $("ns-input").value.trim();
  if (!text) return;
  $("ns-input").value = "";
  chatLine("you", text);
  const pending = chatLine("agent", "Catalog agent is working…");
  try {
    const { text: answer } = await runAgentTurn({
      instructions: await loadInstructions(), history, userText: text, apiKey,
      executeTool: executeSiteAction,
    });
    pending.textContent = answer || "(empty answer)";
    history.push({ role: "user", content: text }, { role: "assistant", content: answer });
  } catch (e) {
    pending.textContent = `Could not run the agent: ${e.message}`;
  }
}
$("ns-send").addEventListener("click", sendChat);
$("ns-input").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
