import { api, isOnline } from "../api.js";
import { navigate } from "../router.js";
import { cropEmoji, esc, noSignalScreenHtml, offlineBannerHtml, rupees, statusChip } from "../ui.js";

export async function renderLedger(root) {
  root.innerHTML = `<div class="glass-card">Loading ledger...</div>`;

  let state;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + noSignalScreenHtml();
      const b = root.querySelector("#retry-conn-btn");
      if (b) b.addEventListener("click", () => renderLedger(root));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load ledger</h2><button class="btn" id="l-retry">Try again</button></section>`;
    root.querySelector("#l-retry").addEventListener("click", () => renderLedger(root));
    return;
  }

  const buyers = Object.entries(state.buyers || {});
  const settled = (state.lots || []).filter((l) => l.status === "settled");

  root.innerHTML = `
    ${offlineBannerHtml()}
    <section class="glass-card">
      <h2>Buyers &amp; credit limits</h2>
      ${buyers.length ? buyers.map(([name, info]) => {
        const limit = Number(info.limit || 0);
        const out = Number(info.outstanding || 0);
        const pct = limit > 0 ? Math.min(100, Math.round((out / limit) * 100)) : 100;
        const over = out > limit;
        return `
          <div style="margin-bottom:14px">
            <div class="lot-title">
              <span>${esc(name)}</span>
              <span>${rupees(out)} / ${rupees(limit)}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${over ? "over" : ""}" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      }).join("") : `<p class="muted">No buyers recorded yet.</p>`}
    </section>

    <section class="glass-card">
      <div class="lot-title" style="margin-bottom:8px">
        <h2>Settled lots (${settled.length})</h2>
        <a class="btn btn-sand" href="/api/export.csv" download="mandi_export.csv">Export CSV</a>
      </div>
      ${settled.length ? settled.map((l) => `
        <div class="lot-row" data-lot-link="${esc(l.lot)}" style="cursor:pointer">
          <div class="emoji-tile">${cropEmoji(l.crop)}</div>
          <div class="lot-body">
            <div class="lot-title">
              <span>Lot ${esc(l.lot)} · ${esc(l.farmer)}</span>
              ${statusChip(l.status)}
            </div>
            <div class="lot-meta">Net ${rupees(l.settlement.farmer_net)} · Buyer ${rupees(l.settlement.buyer_bill)}</div>
          </div>
        </div>
      `).join("") : `<p class="muted">Settled lots will appear here for export.</p>`}
    </section>
  `;

  root.querySelectorAll("[data-lot-link]").forEach((row) => {
    row.addEventListener("click", () => navigate(`/lot/${row.getAttribute("data-lot-link")}`));
  });
}

