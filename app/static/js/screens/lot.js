import { api, isOnline } from "../api.js";
import { cropEmoji, esc, noSignalScreenHtml, offlineBannerHtml, rupees, statusChip } from "../ui.js";
import { speak } from "../voice.js";

export async function renderLot(root, params) {
  const lotId = params.id;
  root.innerHTML = `<div class="glass-card">Loading lot ${esc(lotId)}...</div>`;

  let state;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + noSignalScreenHtml();
      const b = root.querySelector("#retry-conn-btn");
      if (b) b.addEventListener("click", () => renderLot(root, params));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load lot</h2><button class="btn" id="lot-retry">Try again</button></section>`;
    root.querySelector("#lot-retry").addEventListener("click", () => renderLot(root, params));
    return;
  }

  const lot = (state.lots || []).find((l) => String(l.lot) === String(lotId));
  if (!lot) {
    root.innerHTML = `<section class="glass-card"><h2>Lot ${esc(lotId)} not found</h2><p class="muted">Check the lot number or go back to Home.</p><a class="btn" href="#/home">Back to Home</a></section>`;
    return;
  }

  const bidDone = true;
  const weightDone = Boolean(lot.weight);
  const settledDone = lot.status === "settled";
  const s = lot.settlement;

  root.innerHTML = `
    ${offlineBannerHtml()}
    <section class="glass-card">
      <div class="lot-row" style="padding-top:0;border-bottom:0">
        <div class="emoji-tile">${cropEmoji(lot.crop)}</div>
        <div class="lot-body">
          <div class="lot-title">
            <h1>Lot ${esc(lot.lot)} · ${esc(lot.crop)}</h1>
            ${statusChip(lot.status)}
          </div>
          <p class="lot-meta">${esc(lot.farmer || "Farmer pending")} → ${esc(lot.buyer)}</p>
        </div>
      </div>

      <div class="timeline" aria-label="Lot status timeline">
        <div class="tl-step ${bidDone ? "done" : ""}">Bid</div>
        <div class="tl-step ${weightDone ? "done" : ""}">Weighed</div>
        <div class="tl-step ${settledDone ? "done" : ""}">Settled</div>
      </div>

      <div class="kv-grid">
        <div class="kv-box"><small>Rate</small><strong>${rupees(lot.rate)}/kg</strong></div>
        <div class="kv-box"><small>Weight</small><strong>${lot.weight ? `${esc(lot.weight)} kg (${esc(lot.crates)} crates)` : "Pending"}</strong></div>
      </div>
    </section>

    ${s ? `
      <section class="glass-card">
        <h2>Patti breakdown</h2>
        <div class="kv-grid">
          <div class="kv-box"><small>Gross</small><strong>${rupees(s.gross)}</strong></div>
          <div class="kv-box"><small>Commission</small><strong>-${rupees(s.commission)}</strong></div>
          <div class="kv-box"><small>Hamali</small><strong>-${rupees(s.hamali)}</strong></div>
          <div class="kv-box"><small>Advance</small><strong>-${rupees(s.advance)}</strong></div>
        </div>
        <div class="hero-card" style="margin-top:8px">
          <p class="eyebrow">Pay farmer</p>
          <div class="hero-num">${rupees(s.farmer_net)}</div>
          <p class="eyebrow">Buyer bill: ${rupees(s.buyer_bill)}</p>
        </div>
        ${lot.slips ? `
          <pre class="slip">${esc(lot.slips.patti)}</pre>
          <pre class="slip">${esc(lot.slips.bill)}</pre>
          <a class="btn btn-full" href="https://wa.me/?text=${encodeURIComponent(lot.slips.patti)}" target="_blank" rel="noopener">Share on WhatsApp</a>
        ` : ""}
      </section>
    ` : `<section class="glass-card"><p class="muted">Patti and buyer bill will appear once this lot is weighed and settled.</p>${!lot.cancelled ? `<a class="btn btn-full" href="#/weigh?lot=${encodeURIComponent(lot.lot)}">Record weight for Lot ${esc(lot.lot)}</a>` : ""}</section>`}

    <section class="glass-card">
      <h2>Quick correction</h2>
      <div id="lot-cmd-say" class="say-banner hidden" role="status" aria-live="polite"></div>
      <div style="display:flex;gap:8px;margin-top:8px">
        <input id="lot-rate-in" type="number" placeholder="New rate (Rs/kg)" value="${esc(lot.rate)}">
        <button class="btn btn-sand" id="lot-rate-btn">Update rate</button>
      </div>
      ${!lot.cancelled ? `<button class="btn btn-terracotta btn-full" id="lot-cancel-btn" style="margin-top:10px">Cancel lot ${esc(lot.lot)}</button>` : ""}
    </section>
  `;

  function showCmdBanner(msg, isBad = false) {
    const b = root.querySelector("#lot-cmd-say");
    if (!b || !msg) return;
    b.classList.remove("hidden", "bad");
    if (isBad) b.classList.add("bad");
    b.textContent = msg;
  }

  const rateBtn = root.querySelector("#lot-rate-btn");
  rateBtn.addEventListener("click", async () => {
    const val = root.querySelector("#lot-rate-in").value;
    if (!val || Number(val) <= 0) {
      showCmdBanner("Enter a positive rate.", true);
      return;
    }
    rateBtn.disabled = true;
    try {
      const res = await api.command(`lot ${lot.lot} rate ${val}`);
      speak(res.say);
      if (res.status === "repeat") {
        showCmdBanner(res.say, true);
        return;
      }
      await renderLot(root, params);
      const b = root.querySelector("#lot-cmd-say");
      if (b && res.say) {
        b.classList.remove("hidden", "bad");
        if (res.status === "needs_review") b.classList.add("bad");
        b.textContent = res.say;
      }
    } catch {
      showCmdBanner("Could not update rate. Check connection and try again.", true);
    } finally {
      rateBtn.disabled = false;
    }
  });

  const cancelBtn = root.querySelector("#lot-cancel-btn");
  if (cancelBtn) {
    cancelBtn.addEventListener("click", async () => {
      cancelBtn.disabled = true;
      try {
        const res = await api.command(`cancel lot ${lot.lot}`);
        speak(res.say);
        if (res.status === "repeat") {
          showCmdBanner(res.say, true);
          return;
        }
        await renderLot(root, params);
      } catch {
        showCmdBanner("Could not cancel lot. Check connection and try again.", true);
      } finally {
        cancelBtn.disabled = false;
      }
    });
  }
}

