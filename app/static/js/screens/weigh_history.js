import { api, isOnline } from "../api.js";
import { cropEmoji, esc, noSignalScreenHtml, offlineBannerHtml, statusChip } from "../ui.js";

export async function renderWeighHistory(root) {
  root.innerHTML = `<div class="glass-card">Loading weight history...</div>`;

  let state;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + noSignalScreenHtml();
      const b = root.querySelector("#retry-conn-btn");
      if (b) b.addEventListener("click", () => renderWeighHistory(root));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load history</h2><button class="btn" id="wh-retry">Try again</button></section>`;
    root.querySelector("#wh-retry").addEventListener("click", () => renderWeighHistory(root));
    return;
  }

  const weighed = (state.lots || []).filter((l) => l.weight);
  const unmatched = state.unmatched || [];

  root.innerHTML = `
    ${offlineBannerHtml()}
    <section class="glass-card">
      <h2>Weighed lots (${weighed.length})</h2>
      ${weighed.length ? weighed.slice().reverse().map((l) => `
        <div class="lot-row">
          <div class="emoji-tile">${cropEmoji(l.crop)}</div>
          <div class="lot-body">
            <div class="lot-title">
              <span>Lot ${esc(l.lot)} · ${esc(l.crop)}</span>
              ${statusChip(l.status)}
            </div>
            <div class="lot-meta">${esc(l.crates)} crates · ${esc(l.weight)} kg · ${esc(l.farmer || "?")}</div>
          </div>
        </div>
      `).join("") : `<p class="muted">No weights recorded yet. Go to Weigh to record the first weight.</p>`}
    </section>

    <section class="glass-card">
      <h2>Unmatched queue (${unmatched.length})</h2>
      ${unmatched.length ? unmatched.map((u) => `<p class="muted" style="margin:4px 0">${esc(u.text)}</p>`).join("") : `<p class="muted">No unmatched weights.</p>`}
    </section>
  `;
}

