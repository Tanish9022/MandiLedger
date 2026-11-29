import { api, isOnline, syncQueue } from "../api.js";
import { navigate } from "../router.js";
import {
  bindQueueEvents,
  cropEmoji,
  esc,
  noSignalScreenHtml,
  offlineBannerHtml,
  queueCardHtml,
  rupees,
  statusChip,
} from "../ui.js";

export async function renderHome(root) {
  root.innerHTML = `<div class="glass-card">Loading today's mandi...</div>`;

  let state = null;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + queueCardHtml() + noSignalScreenHtml();
      const retryBtn = root.querySelector("#retry-conn-btn");
      if (retryBtn) retryBtn.addEventListener("click", () => renderHome(root));
      bindQueueEvents(root, () => syncQueue().then(() => renderHome(root)), () => renderHome(root));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load ledger</h2><p class="muted">The server did not respond. Check your connection and try again.</p><button class="btn" id="retry-home">Try again</button></section>`;
    root.querySelector("#retry-home").addEventListener("click", () => renderHome(root));
    return;
  }

  const lots = state.lots || [];
  const settled = lots.filter((l) => l.status === "settled");
  const waiting = lots.filter((l) => l.status === "awaiting_weight");
  const review = lots.filter((l) => l.status === "needs_review");
  const totalPayout = settled.reduce((sum, l) => sum + (l.settlement ? l.settlement.farmer_net : 0), 0);

  const nextAction = review.length
    ? `${review.length} lot${review.length > 1 ? "s" : ""} need your review`
    : waiting.length
      ? `${waiting.length} lot${waiting.length > 1 ? "s" : ""} waiting for weight`
      : lots.length
        ? "All open lots are settled"
        : "Ready for the first lot";

  root.innerHTML = `
    ${offlineBannerHtml()}
    <section class="hero-card">
      <p class="eyebrow">Today at the mandi</p>
      <div class="hero-num">${rupees(totalPayout)}</div>
      <p class="hero-sub">${esc(nextAction)}</p>
      <div class="stat-grid">
        <div class="stat-tile"><strong>${lots.length}</strong><span>Lots</span></div>
        <div class="stat-tile"><strong>${settled.length}</strong><span>Settled</span></div>
        <div class="stat-tile"><strong>${waiting.length}</strong><span>Waiting</span></div>
        <div class="stat-tile"><strong>${review.length}</strong><span>Review</span></div>
      </div>
    </section>

    <div class="quick-grid">
      <button class="btn btn-terracotta" id="qa-auction">Speak an auction</button>
      <button class="btn" id="qa-weigh">Weigh (${waiting.length})</button>
      <button class="btn btn-sand" id="qa-review" style="grid-column:1 / -1">Review issues (${review.length + (state.unmatched || []).length})</button>
    </div>

    ${queueCardHtml()}

    <section class="glass-card">
      <h2>Recent lots</h2>
      ${lots.length ? lots.slice().reverse().map((l) => `
        <div class="lot-row" data-lot-link="${esc(l.lot)}" style="cursor:pointer">
          <div class="emoji-tile">${cropEmoji(l.crop)}</div>
          <div class="lot-body">
            <div class="lot-title">
              <span>Lot ${esc(l.lot)} · ${esc(l.crop)}</span>
              ${statusChip(l.status)}
            </div>
            <div class="lot-meta">${esc(l.farmer || "Unknown farmer")} → ${esc(l.buyer || "?")}</div>
            <div class="lot-meta">Rate ${rupees(l.rate)}/kg · ${l.weight ? `${esc(l.weight)} kg` : "Weight pending"}</div>
          </div>
        </div>
      `).join("") : `<p class="muted">No lots yet. Tap "Speak an auction" to record the first bid.</p>`}
    </section>
  `;

  root.querySelector("#qa-auction").addEventListener("click", () => navigate("/auction"));
  root.querySelector("#qa-weigh").addEventListener("click", () => navigate("/weigh"));
  root.querySelector("#qa-review").addEventListener("click", () => navigate("/review"));
  root.querySelectorAll("[data-lot-link]").forEach((row) => {
    row.addEventListener("click", () => navigate(`/lot/${row.getAttribute("data-lot-link")}`));
  });
  bindQueueEvents(root, () => syncQueue().then(() => renderHome(root)), () => renderHome(root));
}

