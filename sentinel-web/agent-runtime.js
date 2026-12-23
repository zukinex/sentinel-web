// Minimal browser agent runtime for Sentinel Web, written for this site.
// It runs the published front agent (instructions loaded from
// sentinel.network.json) against an OpenAI-compatible router with the
// visitor's own key (BYOK). The deterministic check needs no key at all;
// the model only explains code-decided scores and calls the read actions.

export const ROUTER_BASE = "https://api.otari.ai/api/v1";
export const DEFAULT_MODEL = "alibaba/qwen3.8-flash";

export const AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "website_check_vault",
      description: "Read a multisig vault or wallet from public chain data and return Sentinel's security score, quantum-readiness score, signers, threshold, risks and a verification receipt. Read-only; moves no funds.",
      parameters: {
        type: "object", additionalProperties: false,
        required: ["chain", "address"],
        properties: {
          chain: { type: "string", enum: ["qms", "ethereum", "bsc"],
            description: "Chain to read: qms (QMS Testnet 19480), ethereum, or bsc." },
          address: { type: "string",
            description: "Public address, 0x followed by 40 hex characters. Never a private key or seed phrase." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "website_get_sentinel_state",
      description: "Read what this page offers: supported chains, the demo vault, and the last check result in this tab.",
      parameters: { type: "object", additionalProperties: false, properties: {} },
    },
  },
];

// runAgentTurn({instructions, history, userText, apiKey, fetchFn, executeTool})
// -> {text, toolCalls:[{name,args,result}]}. Throws plain errors.
export async function runAgentTurn({ instructions, history = [], userText, apiKey,
  fetchFn = fetch, executeTool, model = DEFAULT_MODEL, routerBase = ROUTER_BASE }) {
  if (!apiKey) throw new Error("No model key yet. The vault check form above works free without a key; paste your own Otari key here only if you want to chat with the agent.");
  const messages = [
    { role: "system", content: instructions },
    ...history,
    { role: "user", content: userText },
  ];
  const toolCalls = [];
  for (let step = 0; step < 4; step++) {
    const res = await fetchFn(`${routerBase}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, tools: AGENT_TOOLS, tool_choice: "auto" }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Model router answered HTTP ${res.status}. ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const msg = data?.choices?.[0]?.message;
    if (!msg) throw new Error("Model router returned no message.");
    const calls = msg.tool_calls || [];
    if (!calls.length) return { text: msg.content || "", toolCalls };
    messages.push({ role: "assistant", content: msg.content || null, tool_calls: calls });
    for (const call of calls) {
      const name = call.function?.name;
      let args = {};
      try { args = JSON.parse(call.function?.arguments || "{}"); } catch { args = {}; }
      let result;
      try { result = await executeTool(name, args); }
      catch (e) { result = { ok: false, reason: String(e?.message || e) }; }
      toolCalls.push({ name, args, result });
      messages.push({ role: "tool", tool_call_id: call.id, name,
        content: JSON.stringify(result).slice(0, 12000) });
    }
  }
  throw new Error("Agent used too many tool steps in one turn.");
}
