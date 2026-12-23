// Browser end-to-end test via Chrome DevTools Protocol. Needs both local
// servers (sentinel-web :8080, registry-catalog-web :8081) and headless
// Chrome with --remote-debugging-port=9223. See README for the command.
// Drive headless Chrome via CDP: consent card decline/allow on both sites.
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function connect(url) {
  const targets = await (await fetch("http://127.0.0.1:9223/json/new?" + encodeURIComponent(url), { method: "PUT" })).json();
  const ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pending = new Map();
  ws.addEventListener("message", e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async expr => {
    const m = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 400));
    return m.result?.result?.value;
  };
  await send("Page.enable"); await send("Runtime.enable");
  await sleep(3500);
  return { ws, evalJs };
}
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };

// Catalog -> Sentinel: decline first
{
  const { ws, evalJs } = await connect("http://localhost:8081/");
  check("catalog lists Noa Sentinel", await evalJs(`document.body.innerText.includes("Noa Sentinel")`));
  await evalJs(`document.getElementById("ask-sentinel").click()`);
  await sleep(600);
  check("consent card shows Sentinel host+request", await evalJs(`!!document.querySelector(".consent-card") && document.querySelector(".consent-card").innerText.includes("127.0.0.1:8080")`));
  await evalJs(`document.querySelector('[data-act="decline"]').click()`);
  await sleep(600);
  check("decline: nothing fetched message", await evalJs(`document.getElementById("partner-status").innerText.includes("Nothing was fetched")`));
  // allow
  await evalJs(`document.getElementById("ask-sentinel").click()`);
  await sleep(600);
  await evalJs(`document.querySelector('[data-act="allow"]').click()`);
  await sleep(15000);
  const txt = await evalJs(`document.getElementById("partner-result").innerText`);
  check("allow: Sentinel answer 85/100", txt.includes("85/100"), JSON.stringify(txt.slice(0, 160)));
  ws.close();
}
// Sentinel -> Catalog: allow
{
  const { ws, evalJs } = await connect("http://127.0.0.1:8080/");
  await evalJs(`document.getElementById("ask-catalog").click()`);
  await sleep(600);
  check("consent card shows catalog host", await evalJs(`document.querySelector(".consent-card")?.innerText.includes("localhost:8081")`));
  await evalJs(`document.querySelector('[data-act="allow"]').click()`);
  await sleep(15000);
  const txt = await evalJs(`document.getElementById("partner-result").innerText`);
  check("allow: catalog answer lists agents+stats", txt.includes("Noa Sentinel") && txt.includes("paid calls"), JSON.stringify(txt.slice(0, 160)));
  ws.close();
}
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
