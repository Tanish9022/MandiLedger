import { api, isOnline } from "../api.js";
import { navigate } from "../router.js";
import { cropEmoji, esc, noSignalScreenHtml, offlineBannerHtml, rupees, statusChip } from "../ui.js";
import { attachHoldToTalk, speak } from "../voice.js";

const DEFAULT_FARMERS = ["Ramesh Baramati", "Ramesh Indapur", "Sunita Pawar"];

export async function renderFarmer(root) {
  root.innerHTML = `<div class="glass-card">Loading my hisaab...</div>`;

  let state;
  try {
    state = await api.state();
  } catch {
    if (!isOnline()) {
      root.innerHTML = offlineBannerHtml() + noSignalScreenHtml();
      const b = root.querySelector("#retry-conn-btn");
      if (b) b.addEventListener("click", () => renderFarmer(root));
      return;
    }
    root.innerHTML = `<section class="glass-card"><h2>Could not load hisaab</h2><button class="btn" id="f-retry">Try again</button></section>`;
    root.querySelector("#f-retry").addEventListener("click", () => renderFarmer(root));
    return;
  }

  const allLots = state.lots || [];
  const names = Array.from(new Set([...DEFAULT_FARMERS, ...allLots.map((l) => l.farmer).filter(Boolean)]));
  let selected = names[0];

  function draw() {
    const myLots = allLots.filter((l) => l.farmer === selected);
    const settled = myLots.filter((l) => l.status === "settled");
    const waiting = myLots.filter((l) => l.status !== "settled" && !l.cancelled);
    const total = settled.reduce((s, l) => s + (l.settlement ? l.settlement.farmer_net : 0), 0);
    const summaryText = `${selected}: ${settled.length} settled, ${waiting.length} waiting. Total payout ${total.toFixed(2)} rupees.`;

    root.innerHTML = `
      ${offlineBannerHtml()}
      <section class="glass-card">
        <label for="farmer-sel" style="display:block;font-weight:600;margin-bottom:6px">Farmer</label>
        <select id="farmer-sel">
          ${names.map((n) => `<option value="${esc(n)}" ${n === selected ? "selected" : ""}>${esc(n)}</option>`).join("")}
        </select>
      </section>

      <section class="hero-card">
        <p class="eyebrow">My Hisaab · ${esc(selected)}</p>
        <div class="hero-num">${rupees(total)}</div>
        <p class="hero-sub">${settled.length} settled, ${waiting.length} waiting</p>
        <div class="quick-grid">
          <button class="btn btn-sand" id="hear-hisaab">Hear my hisaab</button>
          <button class="mic-btn farmer" id="ask-hisaab" style="min-height:48px;padding:10px 12px;font-size:15px">Ask: mera hisaab</button>
        </div>
      </section>

      <div id="farmer-say" class="say-banner hidden" role="status" aria-live="polite"></div>

      <section class="glass-card">
        <h2>My lots (${myLots.length})</h2>
        ${myLots.length ? myLots.map((l) => `
          <div class="lot-row">
            <div class="emoji-tile">${cropEmoji(l.crop)}</div>
            <div class="lot-body">
              <div class="lot-title">
                <span data-lot-link="${esc(l.lot)}" style="cursor:pointer;text-decoration:underline">Lot ${esc(l.lot)} · ${esc(l.crop)}</span>
                ${statusChip(l.status)}
              </div>
              <div class="lot-meta">Rate ${rupees(l.rate)}/kg · ${l.weight ? `${esc(l.weight)} kg` : "Weight pending"}</div>
              ${l.slips ? `
                <pre class="slip">${esc(l.slips.patti)}</pre>
                <a class="btn" href="https://wa.me/?text=${encodeURIComponent(l.slips.patti)}" target="_blank" rel="noopener">Share patti on WhatsApp</a>
              ` : ""}
            </div>
          </div>
        `).join("") : `<p class="muted">No lots for ${esc(selected)} yet.</p>`}
      </section>
    `;

    root.querySelector("#farmer-sel").addEventListener("change", (e) => {
      selected = e.target.value;
      draw();
    });

    const showAndSpeak = () => {
      const b = root.querySelector("#farmer-say");
      b.classList.remove("hidden");
      b.textContent = summaryText;
      speak(summaryText);
    };

    root.querySelector("#hear-hisaab").addEventListener("click", showAndSpeak);
    attachHoldToTalk(root.querySelector("#ask-hisaab"), {
      onTranscript: () => showAndSpeak(),
      onStatus: (msg, isBad) => {
        const b = root.querySelector("#farmer-say");
        b.classList.remove("hidden", "bad");
        if (isBad) b.classList.add("bad");
        b.textContent = msg;
      },
    });

    root.querySelectorAll("[data-lot-link]").forEach((el) => {
      el.addEventListener("click", () => navigate(`/lot/${el.getAttribute("data-lot-link")}`));
    });
  }

  draw();
}

