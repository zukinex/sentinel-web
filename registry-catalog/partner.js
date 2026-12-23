// Consent card logic, shared shape with Sentinel Web: no partner contact
// happens before the visitor allows it. askConsent resolves true/false;
// contact() runs only on true. Declining fetches nothing.
export async function callPartnerWithConsent({ askConsent, contact }) {
  const allowed = await askConsent();
  if (!allowed) return { ok: false, declined: true, reason: "Visitor declined to contact the partner site. Nothing was fetched." };
  return contact();
}

// Browser consent card. Shows partner label, host and the exact request.
// Resolves true on Allow, false on Decline / Escape.
export function consentCard({ label, origin, request }) {
  return new Promise(resolve => {
    const host = (() => { try { return new URL(origin).host; } catch { return origin; } })();
    const wrap = document.createElement("div");
    wrap.className = "consent-backdrop";
    wrap.innerHTML = `
      <div class="consent-card" role="dialog" aria-modal="true" aria-labelledby="consent-title">
        <h3 id="consent-title">Ask ${label}?</h3>
        <p>This page will contact <strong>${host}</strong> and send exactly this request:</p>
        <p class="consent-request"></p>
        <p class="sub">Nothing is sent until you allow it. The partner is read-only:
        it cannot move funds or see any key.</p>
        <div class="row">
          <button class="primary" data-act="allow" type="button">Allow</button>
          <button data-act="decline" type="button">Decline</button>
        </div>
      </div>`;
    wrap.querySelector(".consent-request").textContent = request;
    const done = value => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(value); };
    const onKey = e => { if (e.key === "Escape") done(false); };
    wrap.querySelector('[data-act="allow"]').addEventListener("click", () => done(true));
    wrap.querySelector('[data-act="decline"]').addEventListener("click", () => done(false));
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-act="decline"]').focus();
  });
}
