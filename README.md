# Sentinel Web

**Check the multisig vault before funds enter.**

Two linked websites for the Open Agentic Web Challenge. Each publishes an
agent network that runs in the visitor's browser, and each can call the other
only after the visitor approves a consent card naming the partner, the host,
and the exact request.

- **Sentinel Web** — https://sentinel-vault-check.bonyonkar.workers.dev
  Pick a chain (QMS Testnet 19480, Ethereum, BNB Smart Chain), paste a vault
  address, get a security score and a post-quantum readiness score with
  reasons, a verdict, risk flags, and an evidence receipt (address, chain,
  read time, block number, explorer link). Free, no wallet connection, no AI
  key needed for the check. Code decides the score; a model only explains.
  Scores are Sentinel's own assessment, not an official certification.
- **QMS Agent Registry Catalog** — https://qms-registry-catalog.bonyonkar.workers.dev
  Live catalog of agents payable per call in the QMS Agent Registry
  (https://qms-agent-registry.bonyonkar.workers.dev), read from its public
  API. Read-only: the catalog never pays, signs, or holds an API key.

Rename in progress: sites currently live at dry-bird-599f / falling-salad-dda9 workers.dev; the names above are the target after redeploy from this repo.

The two answer one flow together: the catalog says which agents a team can
pay, Sentinel Web says whether the team vault that would pay is safe before
money moves into it.

## What is new here (December 2026)

- The website agent networks themselves: public `agent-manifest.json` and
  network files, browser runtime, read-only site actions
  (`check_vault`, `list_agents`, `get_registry_stats`), BYOK chat.
- The vault checker for QMS, Ethereum, and BSC in the browser.
- The partner catalog site and the consent card before any peer call.

## What existed before

- **Noa Sentinel AI** Telegram bot, live since 17 December 2026, guarding
  vaults with the same scoring logic this site ports.
- **QMS Agent Registry**, live pay-per-call agent marketplace on QMS
  Testnet (23 paid calls, 4.6 QMS volume, 6 buyers as of 23 December 2026):
  https://github.com/zukinex/qms-agent-registry

## Run locally

```sh
cd sentinel-web && node server.mjs 8080        # http://127.0.0.1:8080/
cd registry-catalog && node server.mjs 8081    # http://localhost:8081/
node sentinel-web/test.mjs                     # 18 tests, needs network
node registry-catalog/test.mjs                 # 16 tests, needs network
```

## Honest limits

- Official Open Agentic conformance file checks pass 21/21 with one local
  http warning per site; the official page check has not run yet.
- Chat with a real model is untested here (no Otari key); the vault check
  and catalog work without any key.
- QMS is a testnet. Nothing here holds keys or moves funds.

## License

MIT — see [LICENSE](LICENSE).
