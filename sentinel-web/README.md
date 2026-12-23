# Sentinel Web — online

Produksi: https://sentinel-vault-check.bonyonkar.workers.dev
Partner katalog: https://qms-registry-catalog.bonyonkar.workers.dev

Website sendiri untuk Open Agentic Web Challenge: cek keamanan vault multisig
**sebelum** investor/tim memasukkan dana. Gratis, tanpa connect wallet,
tanpa kunci AI untuk ceknya. User pilih chain (QMS Testnet 19480, Ethereum,
BNB Smart Chain), paste alamat, keluar skor keamanan + kesiapan post-quantum
dengan alasan, verdict, risiko, dan kwitansi bukti (alamat, chain, waktu baca,
nomor blok, link explorer). Skor diputuskan kode; model hanya menjelaskan.
Skor adalah penilaian Sentinel sendiri, bukan sertifikasi resmi.

## Jalankan lokal

```sh
node server.mjs 8080      # buka http://127.0.0.1:8080/
node test.mjs             # 18 tes: unit + live QMS/Ethereum/BSC (butuh network)
# Partner katalog (terminal kedua):
cd ../registry-catalog-web && node server.mjs 8081   # http://localhost:8081/
```

## File

- `index.html`, `styles.css`, `app.js` — halaman: form cek + chat agent (BYOK opsional)
- `sentinel-core.js` — logika cek + skor, porting dari Noa Sentinel v7 & registry worker
- `agent-runtime.js` — runtime agent browser minimal (OpenAI-compatible, BYOK Otari)
- `site-actions.js` — aksi read-only `check_vault`, `get_sentinel_state`
- `agent-manifest.json`, `sentinel.network.json`, `links.json` — file publik spec
  Open Agentic Web MVP 0.3 (network `sentinel`, front agent `sentinel_concierge`,
  sub-agent `vault_analyst`)
- `_headers` — CORS `*` untuk hosting statis (mis. Cloudflare Pages)
- `partner.js` — kartu persetujuan sebelum memanggil partner katalog
- `server.mjs` — server statis lokal dengan CORS + proxy RPC baca-saja lokal
- `test.mjs` — tes

## Skor (konsisten dengan Sentinel lama)

Keamanan: sama persis v7 (3-of-3 = 85, 1-of-3 = 55, wallet biasa = 20).
Quantum: bonus signer sama persis v7; baseline per chain — QMS 40
(hybrid finality ML-DSA-44 + Ed25519, vault 3-of-3 = 85 seperti live di bot),
Ethereum/BSC 0 (kunci signer klasik), jadi setup sama di chain biasa = 45.
Kontras itu memang peringatannya.

## Sudah dites (23 Des 2026)

- 17/17 tes PASS, termasuk live: vault QMS asli
  `0x142290C42B273d657D71798e9522dFc72fF5dE5C` terbaca 3-of-3, saldo 3 QMS,
  skor 85/85; alamat sama di Ethereum = wallet biasa 20/0; kontrak USDC
  Ethereum = bukan multisig; alamat BSC terbaca; alamat salah & chain salah
  ditolak sebelum RPC.
- Agent runtime dites dengan model scripted (mock): tool call jalan, jawaban
  tampil; tanpa kunci chat menolak dengan jelas, form tetap gratis.
- Server lokal menyajikan semua file 200 + `Access-Control-Allow-Origin: *`.
- RPC ketiga chain menjawab CORS `*` untuk Origin lain (dicek langsung).
  RPC BSC diganti ke `bsc-dataseed.binance.org` karena publicnode kena 429.

## Partner + conformance (23 Des 2026)

- Partner site katalog registry jadi di `../registry-catalog-web/`: daftar
  agent + statistik live dari API publik registry, file spec sendiri.
  Sentinel memanggil katalog dan katalog memanggil Sentinel, dua-duanya
  hanya setelah kartu persetujuan (nama partner, host, request persis).
  Decline = tidak ada yang di-fetch. URL partner produksi
  (`https://qms-registry-catalog.bonyonkar.workers.dev/catalog`,
  `allowed_peers` origin itu saja).
- Tes: Sentinel 18/18 PASS, katalog 16/16 PASS, browser asli 6/6 PASS
  (render live, kartu izin, decline, allow dua arah: katalog→Sentinel
  85/100, Sentinel→katalog daftar agent + 23 paid calls).
- Conformance resmi `conformance/check_site.mjs` dijalankan terhadap kedua
  site lokal setelah script-nya dibaca: file check **21 PASS, 1 WARN**
  (http lokal) di kedua site, partner network dikenali. Hasil FAIL hanya
  karena page check tidak jalan: Chrome mesin ini tidak bisa start dengan
  sandbox sebagai root dan checker tidak mematikan sandbox.
- API registry sudah mengirim header CORS `*` (deploy + verifikasi live
  23 Des 2026 malam); katalog bisa membaca langsung dari browser.

## Belum terbukti / belum dikerjakan

- Page check conformance resmi (butuh Chrome yang bisa sandbox, atau
  setelah deploy HTTPS).
- Chat dengan model asli belum dites (tidak ada kunci Otari di sini);
  nama model default `alibaba/qwen3.8-flash` mengikuti contoh resmi, belum
  terverifikasi dengan kunci kita.
- Redeploy zip terbaru (URL partner workers.dev) via New deployment.
- Belum daftar lomba.
