// Tests for Sentinel Web. Unit tests always run; live tests read real chains
// (QMS vault, Ethereum wallet/contract, BSC wallet) and need network.
// Usage: node test.mjs
import assert from "node:assert";
import { readFile } from "node:fs/promises";
import { CHAINS, securityScore, quantumScore, checkVault, isAddress } from "./sentinel-core.js";
import { runAgentTurn } from "./agent-runtime.js";
import { executeSiteAction } from "./site-actions.js";

let pass = 0, fail = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log(`PASS ${name}`); }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
};
const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const C = "0x3333333333333333333333333333333333333333";
const ZERO = "0x0000000000000000000000000000000000000000";

// --- unit: scores must match Sentinel v7 / registry ---
await t("3-of-3 security = 85 strong (v7)", () => {
  const s = securityScore([A, B, C], 3);
  assert.equal(s.score, 85); assert.equal(s.grade, "strong");
});
await t("3-of-3 quantum on QMS = 85 (v7 live value)", () => {
  assert.equal(quantumScore([A, B, C], 3, CHAINS.qms).score, 85);
});
await t("same 3-of-3 on Ethereum quantum = 45 (classical keys)", () => {
  assert.equal(quantumScore([A, B, C], 3, CHAINS.ethereum).score, 45);
});
await t("2-of-3 quantum QMS = 100, security = 100", () => {
  assert.equal(quantumScore([A, B, C], 2, CHAINS.qms).score, 100);
  assert.equal(securityScore([A, B, C], 2).score, 100);
});
await t("1-of-3 security = 55 weak", () => {
  const s = securityScore([A, B, C], 1);
  assert.equal(s.score, 55); assert.equal(s.grade, "weak");
});
await t("zero signer security = 40 (100-60)", () => {
  assert.equal(securityScore([ZERO, B, C], 2).score, 40);
});
await t("single wallet security = 20, quantum QMS 10 / ETH 0", () => {
  assert.equal(securityScore([], 0).score, 20);
  assert.equal(quantumScore([], 0, CHAINS.qms).score, 10);
  assert.equal(quantumScore([], 0, CHAINS.ethereum).score, 0);
});
await t("address validation", () => {
  assert.ok(isAddress(A)); assert.ok(!isAddress("0x123")); assert.ok(!isAddress("hello"));
});
await t("bad address and bad chain rejected before RPC", async () => {
  await assert.rejects(() => checkVault("qms", "not-an-address"), /not a valid address/);
  await assert.rejects(() => checkVault("solana", A), /Unknown chain/);
});

await t("RPC 429 falls back to second Ethereum RPC", async () => {
  const seen = [];
  const mock = async url => {
    seen.push(url);
    if (seen.length === 1) return { ok: false, status: 429 };
    const item = (id, result) => ({ id, result });
    return { ok: true, json: async () => [
      item(1, "0x0"), item(2, "0x"), item(3, "0x"), item(4, "0x"),
      item(5, "0x"), item(6, "0x0"), item(7, "0x123"),
    ] };
  };
  const r = await checkVault("ethereum", A, mock);
  assert.equal(seen.length, 2);
  assert.match(r.type, /regular wallet/);
});

// --- unit: published files agree with each other ---
await t("manifest + network files consistent", async () => {
  const manifest = JSON.parse(await readFile(new URL("./agent-manifest.json", import.meta.url)));
  const network = JSON.parse(await readFile(new URL("./sentinel.network.json", import.meta.url)));
  const entry = manifest.networks[0];
  assert.equal(entry.name, "sentinel");
  const front = network.tools.find(x => x.name === entry.front_man);
  assert.ok(front?.instructions, "front agent must have instructions");
  for (const tool of front.tools) {
    // A tool is a local agent/action, or a partner network URL.
    assert.ok(network.tools.some(x => x.name === tool) || /^https?:\/\//.test(tool),
      `tool ${tool} defined in network or partner URL`);
  }
  assert.ok(front.tools.includes("https://qms-registry-catalog.bonyonkar.workers.dev/catalog"), "catalog partner declared");
  assert.equal(network.link_labels["https://qms-registry-catalog.bonyonkar.workers.dev/catalog"], "QMS Agent Registry Catalog");
  assert.ok(manifest.llm_router.base_url.startsWith("https://"));
  assert.deepEqual(manifest.allowed_peers, ["https://qms-registry-catalog.bonyonkar.workers.dev"]);
  assert.equal(manifest.peer_policy.mode, "closed");
});

// --- unit: agent runtime with a scripted model (no real key) ---
await t("agent turn: scripted model calls check tool, then answers", async () => {
  let calls = 0;
  const scripted = async () => {
    calls++;
    const message = calls === 1
      ? { role: "assistant", content: null, tool_calls: [{
          id: "call1", type: "function",
          function: { name: "website_get_sentinel_state", arguments: "{}" } }] }
      : { role: "assistant", content: "Sentinel checks vaults on QMS, Ethereum and BSC." };
    return { ok: true, json: async () => ({ choices: [{ message }] }) };
  };
  const out = await runAgentTurn({
    instructions: "You are Sentinel.", userText: "What do you do?",
    apiKey: "test-key", fetchFn: scripted, executeTool: executeSiteAction,
  });
  assert.equal(calls, 2);
  assert.equal(out.toolCalls[0].name, "website_get_sentinel_state");
  assert.match(out.text, /QMS/);
});
await t("agent turn without key refuses clearly", async () => {
  await assert.rejects(
    () => runAgentTurn({ instructions: "x", userText: "hi", apiKey: "", executeTool: executeSiteAction }),
    /works free without a key/);
});

// --- live: real chains ---
await t("LIVE QMS vault 0x1422…dE5C is 3-of-3, 85/85", async () => {
  const r = await checkVault("qms", "0x142290C42B273d657D71798e9522dFc72fF5dE5C");
  console.log(`  type=${r.type} rule=${r.threshold}-of-${r.owners.length} balance=${r.balance} block=${r.receipt.blockNumber}`);
  assert.equal(r.type, "multisig vault");
  assert.equal(r.owners.length, 3); assert.equal(r.threshold, 3);
  assert.equal(r.security.score, 85); assert.equal(r.quantum.score, 85);
  assert.ok(r.receipt.blockNumber > 0);
});
await t("LIVE Ethereum regular wallet is not multisig", async () => {
  // Demo vault address has no code on Ethereum: a plain wallet there.
  const r = await checkVault("ethereum", "0x142290C42B273d657D71798e9522dFc72fF5dE5C");
  console.log(`  type=${r.type} balance=${r.balance} block=${r.receipt.blockNumber}`);
  assert.match(r.type, /regular wallet/);
  assert.equal(r.security.score, 20); assert.equal(r.quantum.score, 0);
  assert.match(r.verdict, /STOP/);
});
await t("LIVE Ethereum USDC contract is not a Safe multisig", async () => {
  const r = await checkVault("ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  console.log(`  type=${r.type} block=${r.receipt.blockNumber}`);
  assert.match(r.type, /contract \(not a Safe multisig\)/);
});
await t("LIVE BSC address read", async () => {
  const r = await checkVault("bsc", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
  console.log(`  type=${r.type} balance=${r.balance} block=${r.receipt.blockNumber}`);
  assert.equal(r.chainId, 56); assert.ok(r.receipt.blockNumber > 0);
});
await t("LIVE same demo address on Ethereum (contrast path)", async () => {
  const r = await checkVault("ethereum", "0x142290C42B273d657D71798e9522dFc72fF5dE5C");
  console.log(`  type=${r.type} security=${r.security.score} quantum=${r.quantum.score}`);
  assert.ok(r.receipt.explorer.startsWith("https://etherscan.io/"));
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
