import { api, isOnline } from "../api.js";
import { esc, noSignalScreenHtml, offlineBannerHtml, rupees, statusChip } from "../ui.js";

export async function renderReview(root) {
  root.innerHTML = `<div class="glass-card">Loading review items...</div>`;

  let state;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + noSignalScreenHtml();
      const b = root.querySelector("#retry-conn-btn");
      if (b) b.addEventListener("click", () => renderReview(root));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load review</h2><p class="muted">Server unreachable. Try again.</p><button class="btn" id="r-retry">Try again</button></section>`;
    root.querySelector("#r-retry").addEventListener("click", () => renderReview(root));
    return;
  }

  const reviewLots = (state.lots || []).filter((l) => l.status === "needs_review");
  const openLots = (state.lots || []).filter((l) => !l.weight && !l.cancelled);
  const unmatched = state.unmatched || [];

  root.innerHTML = `
    ${offlineBannerHtml()}
    <section class="glass-card">
      <h2>Needs confirmation (${reviewLots.length})</h2>
      ${reviewLots.length ? reviewLots.map((l) => `
        <div class="lot-row">
          <div class="lot-body">
            <div class="lot-title">
              <span>Lot ${esc(l.lot)} · ${esc(l.crop)}</span>
              ${statusChip(l.status)}
            </div>
            <p class="lot-meta">${esc(l.farmer || "Ambiguous farmer")} · ${esc(l.buyer)} · ${rupees(l.rate)}/kg</p>
            <div class="chip-row">
              ${(l.candidates || []).map((c) => `
                <button class="chip-btn" data-pick-lot="${esc(l.lot)}" data-pick-farmer="${esc(c.name)}">${esc(c.name)} (${esc(c.village)})</button>
              `).join("")}
              ${(l.issues || []).some((i) => i === "credit_limit" || i === "unknown_buyer" || i === "negative_payout") ? `
                <button class="btn" data-approve-lot="${esc(l.lot)}">
                  ${l.issues.includes("credit_limit") ? "Approve credit limit" : l.issues.includes("negative_payout") ? "Approve advance > gross" : "Approve unknown buyer"}
                </button>
              ` : ""}
            </div>
          </div>
        </div>
      `).join("") : `<p class="muted">Nothing needs confirmation. Speak an auction or weight to continue.</p>`}
    </section>

    <section class="glass-card">
      <h2>Unmatched weights (${unmatched.length})</h2>
      ${unmatched.length ? unmatched.map((u, idx) => `
        <div class="lot-row">
          <div class="lot-body">
            <p style="margin:0 0 6px;font-weight:600">${esc(u.text)}</p>
            ${openLots.length ? `
              <div style="display:flex;gap:8px;align-items:center">
                <select id="um-sel-${idx}" aria-label="Choose lot">
                  ${openLots.map((l) => `<option value="${esc(l.lot)}">Lot ${esc(l.lot)} (${esc(l.crop)})</option>`).join("")}
                </select>
                <button class="btn" data-assign-idx="${idx}">Assign</button>
              </div>
            ` : `<p class="muted">No open lots awaiting weight. Record the auction bid first.</p>`}
          </div>
        </div>
      `).join("") : `<p class="muted">No unmatched weights.</p>`}
    </section>
  `;

  root.querySelectorAll("[data-pick-lot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await api.confirm(btn.getAttribute("data-pick-lot"), btn.getAttribute("data-pick-farmer"), false);
        renderReview(root);
      } catch {
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-approve-lot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await api.confirm(btn.getAttribute("data-approve-lot"), null, true);
        renderReview(root);
      } catch {
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-assign-idx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.getAttribute("data-assign-idx"));
      const sel = root.querySelector(`#um-sel-${idx}`);
      if (sel) {
        btn.disabled = true;
        try {
          await api.assign(idx, sel.value);
          renderReview(root);
        } catch {
          btn.disabled = false;
        }
      }
    });
  });
}

