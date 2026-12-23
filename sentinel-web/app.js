import { checkVault } from "./sentinel-core.js";
import { executeSiteAction, DEMO_VAULT } from "./site-actions.js";
import { runAgentTurn } from "./agent-runtime.js";
import { callPartnerWithConsent, consentCard } from "./partner.js";

const CATALOG_PARTNER = {
  label: "QMS Agent Registry Catalog",
  origin: "https://qms-registry-catalog.bonyonkar.workers.dev",
  actionsModule: "https://qms-registry-catalog.bonyonkar.workers.dev/site-actions.js",
};

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const scoreClass = n => n >= 80 ? "good" : n >= 50 ? "mid" : "bad";

function render(r) {
  const el = $("result");
  el.hidden = false;
  el.innerHTML = `
    <p class="verdict">${esc(r.verdict)}</p>
    <div class="scores">
      <div class="score ${scoreClass(r.security.score)}">
        <div>Security score</div><div class="num">${r.security.score}/100</div>
        <div>${esc(r.security.grade)}</div>
        <ul>${r.security.reasons.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>
      <div class="score ${scoreClass(r.quantum.score)}">
        <div>Post-quantum readiness</div><div class="num">${r.quantum.score}/100</div>
        <div>${esc(r.quantum.note)}</div>
        <ul>${r.quantum.reasons.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      </div>
    </div>
    <p><strong>Type:</strong> ${esc(r.type)}<br>
    <strong>Balance:</strong> ${r.balance.toFixed(4)} ${esc(r.symbol)}
    ${r.owners.length ? `<br><strong>Rule:</strong> ${r.threshold} of ${r.owners.length} signers must sign<br>
    <strong>Signers:</strong><br>${r.owners.map((o, i) => `${i + 1}. <span class="mono">${esc(o)}</span>`).join("<br>")}` : ""}
    </p>
    <p><strong>Risk check</strong></p>
    <ul>${r.risks.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <p><strong>Receipt</strong><br>
    Address: <span class="mono">${esc(r.receipt.address)}</span><br>
    Chain: ${esc(r.receipt.chain)} (${r.receipt.chainId}) · Read at: ${esc(r.receipt.readAt)} ·
    Block: ${r.receipt.blockNumber}<br>
    Verify: <a href="${esc(r.receipt.explorer)}" target="_blank" rel="noopener">${esc(r.receipt.explorer)}</a></p>
    <p class="sub">${esc(r.disclaimer)}</p>`;
}

async function doCheck() {
  const btn = $("check");
  btn.disabled = true;
  $("status").textContent = "Reading the chain…";
  try {
    const r = await checkVault($("chain").value, $("address").value);
    render(r);
    $("status").textContent = "Done. Verify the receipt on the explorer.";
  } catch (e) {
    $("result").hidden = true;
    $("status").textContent = `Could not check: ${e.message}`;
  } finally { btn.disabled = false; }
}

$("check").addEventListener("click", doCheck);
$("address").addEventListener("keydown", e => { if (e.key === "Enter") doCheck(); });
$("demo-qms").addEventListener("click", () => {
  $("chain").value = "qms"; $("address").value = DEMO_VAULT; doCheck();
});
$("demo-eth").addEventListener("click", () => {
  $("chain").value = "ethereum"; $("address").value = DEMO_VAULT; doCheck();
});

// --- Partner call: Registry Catalog, only after the consent card ---
$("ask-catalog").addEventListener("click", async () => {
  const query = $("partner-query").value.trim();
  const request = query
    ? `List registry agents matching "${query}", with prices.`
    : "List all registry agents, with prices and live stats.";
  $("partner-status").textContent = "";
  $("partner-result").innerHTML = "";
  const out = await callPartnerWithConsent({
    askConsent: () => consentCard({ label: CATALOG_PARTNER.label, origin: CATALOG_PARTNER.origin, request }),
    contact: async () => {
      const mod = await import(CATALOG_PARTNER.actionsModule);
      const [list, stats] = await Promise.all([
        mod.executeSiteAction("list_agents", { query }),
        mod.executeSiteAction("get_registry_stats"),
      ]);
      return { ok: list.ok && stats.ok, list, stats };
    },
  }).catch(e => ({ ok: false, reason: e.message }));
  if (out.declined) { $("partner-status").textContent = out.reason; return; }
  if (!out.ok) { $("partner-status").textContent = `Catalog could not answer: ${out.reason || "unknown error"}`; return; }
  const s = out.stats.stats;
  $("partner-status").textContent = "Answer from QMS Agent Registry Catalog:";
  $("partner-result").innerHTML = `
    <p>${s.transactions} paid calls · ${esc(s.volumeQms)} QMS volume · ${s.buyers} buyers</p>
    <ul>${out.list.agents.map(a =>
      `<li><strong>${esc(a.name)}</strong> — ${esc(a.tagline)} (${esc(a.priceQms)} QMS/call)</li>`).join("")}</ul>
    <p class="sub">Read at ${esc(out.list.receipt.readAt)} from the registry public API.</p>`;
});

// --- Agent chat (BYOK). Instructions come from the published network file,
// so the page runs exactly what other sites can load. ---
let apiKey = "";
let instructions = null;
const history = [];

$("ns-apply").addEventListener("click", () => {
  apiKey = $("ns-key").value.trim();
  $("key-status").textContent = apiKey
    ? "Key saved for this tab only. It goes only to the model router."
    : "No key. The vault check above still works free.";
});

async function loadInstructions() {
  if (instructions) return instructions;
  const res = await fetch("./sentinel.network.json");
  const network = await res.json();
  instructions = network.tools.find(t => t.name === "sentinel_concierge").instructions;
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
  const pending = chatLine("agent", "Sentinel is working…");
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
