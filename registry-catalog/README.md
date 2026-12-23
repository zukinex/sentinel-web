# QMS Agent Registry Catalog — partner site (online)

Produksi: https://qms-registry-catalog.bonyonkar.workers.dev
Partner Sentinel: https://sentinel-vault-check.bonyonkar.workers.dev

Partner site untuk Sentinel Web di Open Agentic Web Challenge. Katalog ini
menampilkan agent yang bisa dibayar per panggilan di QMS Agent Registry,
dibaca live dari API publik registry (`/api/agents`, `/api/stats`):
nama, deskripsi, harga QMS per call, provider, ketersediaan, plus statistik
23 paid calls / 4.6 QMS / 6 buyers (per 23 Des 2026). Read-only: katalog
tidak membayar, tidak sign, tidak memegang API key. Bayar tetap di registry.

Dua site saling membutuhkan:

- **Katalog** menjawab: agent apa saja yang bisa dibayar, berapa harganya.
- **Sentinel Web** (`../sentinel-web/`) menjawab: vault tim yang akan
  membayar itu aman tidak, sebelum dana masuk.

Setiap panggilan partner lewat **kartu persetujuan** dulu: kartu menyebut
nama partner, host, dan request persisnya. Decline = tidak ada yang di-fetch.

## Jalankan lokal (dua terminal)

```sh
cd ../sentinel-web && node server.mjs 8080        # http://127.0.0.1:8080/
cd ../registry-catalog-web && node server.mjs 8081 # http://localhost:8081/
node test.mjs                                      # 16 tes unit + live
```

Host sengaja beda (`127.0.0.1` vs `localhost`) supaya dua origin terpisah,
sesuai pola dua site terhubung di spec. URL partner di file network dan
`allowed_peers` sudah URL HTTPS produksi kedua site (workers.dev).

Tes browser (Chrome headless + CDP, kedua server jalan):

```sh
chrome --headless=new --no-sandbox --remote-debugging-port=9223 about:blank &
node test-browser.mjs   # 6 tes: render katalog, kartu izin, decline, allow dua arah
```

## File

- `index.html`, `styles.css`, `app.js` — katalog + tanya Sentinel + chat BYOK
- `catalog-core.js` — baca + normalisasi API registry, filter, kwitansi baca
- `partner.js` — kartu persetujuan (salinan sama di sentinel-web)
- `site-actions.js` — aksi read-only `list_agents`, `get_registry_stats`,
  `get_catalog_state`
- `agent-runtime.js` — runtime agent browser minimal (BYOK Otari)
- `agent-manifest.json`, `catalog.network.json`, `links.json` — file publik
  spec Open Agentic Web; front agent `catalog_concierge`, partner
  `https://sentinel-vault-check.bonyonkar.workers.dev/sentinel` di tools + `link_labels`,
  `allowed_peers` hanya origin Sentinel, peer policy closed
- `server.mjs` — server statis lokal + proxy baca-saja API registry
- `test.mjs`, `test-browser.mjs` — tes

## Celah jujur: CORS registry

API registry **sudah mengirim header CORS `*`** (deploy worker CORS +
verifikasi live 23 Des 2026 malam di /api/agents dan /api/stats), jadi
browser katalog bisa membacanya langsung. Proxy lokal tetap ada hanya
untuk pengembangan lokal.

Hal sama untuk RPC di Sentinel Web: server lokalnya punya proxy RPC
baca-saja untuk tes lokal; RPC publik sendiri sebenarnya mengirim CORS,
jadi produksi statis tidak membutuhkannya.

## Sudah dites (23 Des 2026)

- `node test.mjs` 16/16 PASS: normalisasi + payload rusak ditolak, filter,
  decline tidak menghubungi partner, allow menghubungi sekali, manifest +
  network konsisten dan partner terdeklarasi dua arah, agent scripted,
  live API registry (4 agent, 23 tx), file partner terbaca cross-origin
  dua arah, proxy katalog, aksi Sentinel 85/85.
- Sentinel Web `node test.mjs` 18/18 PASS (termasuk fallback RPC saat 429).
- Browser asli (Chrome headless): katalog render data live; kartu izin
  muncul sebelum kontak; Decline = tidak ada fetch; Allow katalog→Sentinel
  menjawab 85/100; Allow Sentinel→katalog menjawab daftar agent + statistik.
  6/6 PASS.
- Conformance resmi `conformance/check_site.mjs` (repo cognizant-ai-labs/
  agentic-web, dibaca dulu sebelum dijalankan): file check kedua site
  **21 PASS, 1 WARN** (http lokal; produksi harus HTTPS), partner network
  dikenali (N8/N9 PASS). Hasil akhir FAIL hanya karena page check tidak
  jalan: Chrome di mesin ini tidak bisa start dengan sandbox sebagai root,
  dan checker tidak pernah mematikan sandbox. Page check resmi belum
  terbukti; tes browser sendiri di atas bukan pengganti resminya.

## Belum terbukti / belum dikerjakan

- Page check conformance resmi (butuh Chrome yang bisa sandbox, atau
  jalankan setelah deploy HTTPS).
- Chat model asli (tidak ada kunci Otari di sini); nama model mengikuti
  contoh resmi.
- Deploy + ganti URL partner lokal ke HTTPS produksi.
- Header CORS di registry live (keputusan user, registry tidak disentuh).
- Belum daftar lomba.
