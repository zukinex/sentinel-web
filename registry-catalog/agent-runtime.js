// Minimal browser agent runtime for Registry Catalog, same shape as
// Sentinel Web: published instructions, visitor's own key (BYOK), read-only
// site actions. The catalog itself needs no key.
export const ROUTER_BASE = "https://api.otari.ai/api/v1";
export const DEFAULT_MODEL = "alibaba/qwen3.8-flash";

export const AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "website_list_agents",
      description: "List agents in the QMS Agent Registry from its public API, optionally filtered by a query word. Read-only.",
      parameters: {
        type: "object", additionalProperties: false,
        properties: { query: { type: "string", description: "Optional filter word." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "website_get_registry_stats",
      description: "Read live registry stats: transactions, volume, buyers, sellers, agents listed. Read-only.",
      parameters: { type: "object", additionalProperties: false, properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "website_get_catalog_state",
      description: "Read what this catalog site offers and the last catalog read in this tab.",
      parameters: { type: "object", additionalProperties: false, properties: {} },
    },
  },
];

export async function runAgentTurn({ instructions, history = [], userText, apiKey,
  fetchFn = fetch, executeTool, model = DEFAULT_MODEL, routerBase = ROUTER_BASE }) {
  if (!apiKey) throw new Error("No model key yet. The catalog above works free without a key; paste your own Otari key here only if you want to chat with the agent.");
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
