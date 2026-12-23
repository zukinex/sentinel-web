// Site actions Sentinel Web offers to agents. Both are read-only: checking a
// vault moves no funds, so there is no irreversible action on this site.
import { checkVault, CHAINS } from "./sentinel-core.js";

export const DEMO_VAULT = "0x142290C42B273d657D71798e9522dFc72fF5dE5C";
let lastCheck = null;

export async function executeSiteAction(name, args = {}) {
  if (name === "website_check_vault" || name === "check_vault") {
    const result = await checkVault(args.chain, args.address);
    lastCheck = result;
    return { ok: true, ...result };
  }
  if (name === "website_get_sentinel_state" || name === "get_sentinel_state") {
    return {
      ok: true,
      site: "Sentinel Web",
      purpose: "Check a multisig vault before investor or team funds enter it.",
      chains: Object.values(CHAINS).map(c => ({ key: c.key, name: c.name, chainId: c.chainId })),
      demoVault: { chain: "qms", address: DEMO_VAULT },
      free: true, walletConnection: false, keyNeededForCheck: false,
      lastCheck,
    };
  }
  return { ok: false, reason: `Unknown action ${name}` };
}

export class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "check_vault",
      description: "Read a multisig vault or wallet from public chain data (qms, ethereum, bsc) and return security score, quantum-readiness, signers, threshold, risks and a verification receipt.",
      effect: "read",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["chain", "address"],
        properties: {
          chain: { type: "string", enum: ["qms", "ethereum", "bsc"] },
          address: { type: "string", description: "Public address, 0x + 40 hex. Never a private key or seed." },
        },
      },
      execute: args => executeSiteAction("check_vault", args),
    });
    actions.register({
      name: "get_sentinel_state",
      description: "Read supported chains, the demo vault and the last check in this tab.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      execute: () => executeSiteAction("get_sentinel_state"),
    });
  }
}
