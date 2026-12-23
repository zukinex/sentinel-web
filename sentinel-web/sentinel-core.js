// Sentinel Web core — deterministic vault checking. Code decides the scores;
// any model only explains them. Logic ported from Noa Sentinel v7
// (~/workspace/proactivity/noa-sentinel-code-v7.js) and the registry worker,
// which agree with each other. The only extension: the quantum baseline is
// per-chain (QMS hybrid finality = 40 as in the original; Ethereum/BSC use
// classical signatures only, baseline 0), so the same vault setup scores
// lower on an ordinary chain. That contrast is the product's warning.

export const CHAINS = {
  qms: {
    key: "qms", name: "QMS Testnet", chainId: 19480, symbol: "QMS",
    rpc: "https://rpc.testnet.qms.finance",
    explorer: "https://testnet.qmsscan.io",
    quantumBaseline: 40,
    quantumChainNote: "QMS hybrid finality (ML-DSA-44 + Ed25519) protects the chain",
  },
  ethereum: {
    key: "ethereum", name: "Ethereum", chainId: 1, symbol: "ETH",
    rpc: "https://ethereum-rpc.publicnode.com",
    rpcFallbacks: ["https://eth.drpc.org"],
    explorer: "https://etherscan.io",
    quantumBaseline: 0,
    quantumChainNote: "Ethereum signer keys are classical secp256k1, not post-quantum",
  },
  bsc: {
    key: "bsc", name: "BNB Smart Chain", chainId: 56, symbol: "BNB",
    rpc: "https://bsc-dataseed.binance.org",
    explorer: "https://bscscan.com",
    quantumBaseline: 0,
    quantumChainNote: "BNB Smart Chain signer keys are classical secp256k1, not post-quantum",
  },
};

export const ZERO = "0x0000000000000000000000000000000000000000";
export const SENTINEL_ADDR = "0x0000000000000000000000000000000000000001";
const SELECTORS = { owners: "0xa0e67e2b", threshold: "0xe75235b8", nonce: "0xaffed0e0" };

export function isAddress(s) { return /^0x[0-9a-fA-F]{40}$/.test((s || "").trim()); }

export function decodeAddressArray(hex) {
  if (!hex || hex === "0x") return [];
  const raw = hex.replace(/^0x/, "");
  if (raw.length < 128) return [];
  const len = parseInt(raw.slice(64, 128), 16);
  if (!Number.isFinite(len) || len > 1000) return [];
  const out = [];
  for (let i = 0; i < len; i++) {
    const word = raw.slice(128 + i * 64, 128 + (i + 1) * 64);
    if (word.length < 64) break;
    out.push("0x" + word.slice(24).toLowerCase());
  }
  return out;
}

// Same deductions as Sentinel v7, each with its reason spelled out.
export function securityScore(owners, threshold) {
  if (!owners.length) return { score: 20, grade: "single key",
    reasons: ["Not a multisig: one private key controls everything (score fixed at 20)."] };
  let score = 100; const reasons = ["Start at 100 for a multisig vault."];
  if (owners.includes(ZERO) || owners.includes(SENTINEL_ADDR)) {
    score -= 60; reasons.push("-60: a signer is the zero/sentinel address, which can never sign.");
  }
  if (new Set(owners).size !== owners.length) {
    score -= 25; reasons.push("-25: the same signer appears more than once.");
  }
  if (threshold === 1 && owners.length > 1) {
    score -= 45; reasons.push("-45: threshold is 1, so one key alone can move all funds.");
  }
  if (threshold === owners.length && owners.length > 1) {
    score -= 15; reasons.push("-15: every signer must sign; one lost key locks the funds.");
  }
  if (owners.length === 1) {
    score -= 40; reasons.push("-40: only one signer; this is a single key wearing a vault costume.");
  }
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 85 ? "strong" : score >= 65 ? "fair" : score >= 40 ? "weak" : "dangerous";
  return { score, grade, reasons };
}

// Same bonuses as Sentinel v7; baseline now comes from the chain.
export function quantumScore(owners, threshold, chain) {
  const baseline = chain?.quantumBaseline ?? 40;
  if (!owners.length) {
    const score = baseline > 0 ? 10 : 0;
    return { score, note: "single classical key, no redundancy",
      reasons: [`Not a multisig on ${chain?.name || "this chain"}: score ${score}.`] };
  }
  let score = baseline;
  const reasons = [`Chain baseline ${baseline}: ${chain?.quantumChainNote || "chain-level readiness"}.`];
  if (owners.length >= 3) { score += 25; reasons.push("+25: three or more signers."); }
  else if (owners.length === 2) { score += 15; reasons.push("+15: two signers."); }
  if (threshold >= 2) { score += 20; reasons.push("+20: at least two signatures required."); }
  if (threshold < owners.length) { score += 15; reasons.push("+15: a compromised signer can be rotated out."); }
  if (owners.includes(ZERO) || owners.includes(SENTINEL_ADDR)) {
    score -= 30; reasons.push("-30: a signer is the zero/sentinel address.");
  }
  score = Math.max(0, Math.min(100, score));
  const note = score >= 80 ? "well positioned for signer rotation if keys must migrate"
    : score >= 55 ? "partially ready; more signers would ease key migration"
    : "not ready; signer setup or classical keys would block a key migration";
  return { score, note, reasons };
}

export function riskLines(owners, threshold, balance) {
  const risks = [];
  if (owners.includes(ZERO)) risks.push("DANGER: a signer is the zero address (0x000...0000). It has no private key and can never sign.");
  if (owners.includes(SENTINEL_ADDR)) risks.push("DANGER: a signer is the sentinel address 0x000...0001, an internal Safe marker, not a human wallet.");
  if (new Set(owners).size !== owners.length) risks.push("WARNING: the same signer appears more than once.");
  if (threshold === 1 && owners.length > 1) risks.push(`WARNING: threshold is 1 of ${owners.length} signers - one key alone can move all funds, the multisig does not protect you.`);
  if (threshold === owners.length && owners.length > 1) risks.push(`NOTE: ${threshold} of ${owners.length} - every signer must sign. Safe against one stolen key, but if one key is lost, funds are locked.`);
  if (balance === 0) risks.push("NOTE: vault balance is empty.");
  return risks;
}

async function rpcBatch(chain, calls, fetchFn) {
  // Try the main RPC, then fallbacks on rate-limit/server/network failure.
  // Data still comes from a public RPC of the same chain, or not at all.
  let lastError;
  const urls = [chain.rpc, ...(chain.rpcFallbacks || [])];
  // Local prototype only: if the browser cannot reach the public RPCs, the
  // local server's read-only proxy (same origin as this module) can. On
  // static production hosting this path 404s and the original error stands.
  if (typeof document !== "undefined") {
    urls.push(new URL(`/rpc-proxy/${chain.key}`, import.meta.url).href);
  }
  for (const url of urls) {
    try {
      const res = await fetchFn(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(calls.map((c, i) => ({ jsonrpc: "2.0", id: i + 1, ...c }))),
      });
      if (!res.ok) throw new Error(`${chain.name} RPC answered HTTP ${res.status}`);
      const out = await res.json();
      const byId = {};
      for (const item of Array.isArray(out) ? out : [out]) byId[item.id] = item;
      return byId;
    } catch (e) { lastError = e; }
  }
  throw lastError;
}

// Read one address on one chain and score it. Throws with a plain reason on
// bad input or RPC failure; never invents data it could not read.
export async function checkVault(chainKey, address, fetchFn = fetch) {
  const chain = CHAINS[chainKey];
  if (!chain) throw new Error(`Unknown chain "${chainKey}". Choose qms, ethereum or bsc.`);
  const addr = (address || "").trim();
  if (!isAddress(addr)) throw new Error("That is not a valid address. It must be 0x followed by 40 hex characters.");
  const byId = await rpcBatch(chain, [
    { method: "eth_getBalance", params: [addr, "latest"] },
    { method: "eth_getCode", params: [addr, "latest"] },
    { method: "eth_call", params: [{ to: addr, data: SELECTORS.owners }, "latest"] },
    { method: "eth_call", params: [{ to: addr, data: SELECTORS.threshold }, "latest"] },
    { method: "eth_call", params: [{ to: addr, data: SELECTORS.nonce }, "latest"] },
    { method: "eth_getTransactionCount", params: [addr, "latest"] },
    { method: "eth_blockNumber", params: [] },
  ], fetchFn);
  if (!byId[1]?.result) throw new Error(`Could not read the balance from the ${chain.name} RPC. Try again.`);
  const balance = Number(BigInt(byId[1].result)) / 1e18;
  const code = byId[2]?.result || "0x";
  const owners = decodeAddressArray(byId[3]?.result || "0x");
  const threshold = owners.length && byId[4]?.result ? parseInt(byId[4].result, 16) : 0;
  const type = owners.length ? "multisig vault"
    : (code !== "0x" ? "contract (not a Safe multisig)" : "regular wallet (not a multisig)");
  const nonce = owners.length && byId[5]?.result
    ? parseInt(byId[5].result, 16) : parseInt(byId[6]?.result || "0x0", 16);
  const blockNumber = byId[7]?.result ? parseInt(byId[7].result, 16) : null;
  const sec = securityScore(owners, threshold);
  const q = quantumScore(owners, threshold, chain);
  const risks = owners.length ? riskLines(owners, threshold, balance)
    : ["One private key controls this address. If that key is lost or stolen, the funds are gone - a multisig vault spreads that risk."];
  const verdict = !owners.length
    ? "STOP: this is not a multisig vault. Do not put team or investor funds here expecting multisig protection."
    : sec.score >= 85 ? "Vault configuration looks strong. Still confirm the signers are the people you expect before sending funds."
    : sec.score >= 65 ? "Usable, but read the risk notes and fix what you can before sending serious funds."
    : "STOP: fix the danger signs below before any team or investor funds enter this vault.";
  return {
    address: addr, chain: chain.name, chainKey, chainId: chain.chainId,
    type, balance, symbol: chain.symbol,
    owners, threshold, nonce,
    security: sec, quantum: q, risks, verdict,
    receipt: {
      address: addr, chain: chain.name, chainId: chain.chainId,
      readAt: new Date().toISOString(), blockNumber,
      explorer: `${chain.explorer}/address/${addr}`,
      rpcHost: new URL(chain.rpc).host,
    },
    disclaimer: "Scores are Sentinel's own assessment from public chain data, not an official certification. Sentinel only reads public data; it holds no keys and cannot move funds.",
  };
}

export function reportText(r) {
  const lines = [
    `Sentinel Web report - ${r.address}`,
    `Chain: ${r.chain} (${r.chainId})`,
    `Type: ${r.type}`,
    `Balance: ${r.balance.toFixed(4)} ${r.symbol}`,
  ];
  if (r.owners.length) {
    lines.push(`Rule: ${r.threshold} of ${r.owners.length} signers must sign`, "Signers:",
      ...r.owners.map((o, i) => `  ${i + 1}. ${o}`));
  }
  lines.push(
    `Security score: ${r.security.score}/100 (${r.security.grade})`,
    ...r.security.reasons.map(x => `  ${x}`),
    `Quantum-readiness: ${r.quantum.score}/100 - ${r.quantum.note}.`,
    ...r.quantum.reasons.map(x => `  ${x}`),
    `Verdict: ${r.verdict}`,
    "Risk check:", ...r.risks.map(x => `- ${x}`),
    `Receipt: read at ${r.receipt.readAt}, block ${r.receipt.blockNumber}, verify at ${r.receipt.explorer}`,
    r.disclaimer,
  );
  return lines.join("\n");
}
