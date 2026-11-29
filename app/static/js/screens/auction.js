import { api, isOnline, queueEntry, syncQueue } from "../api.js";
import { navigate } from "../router.js";
import {
  bindQueueEvents,
  esc,
  offlineBannerHtml,
  queueCardHtml,
  rupees,
} from "../ui.js";
import { attachHoldToTalk, speak, speechSupportMessage } from "../voice.js";

const SAMPLE_AUCTIONS = [
  "Lot 14, Ramesh Baramati, tamatar, rate 42 rupees, buyer Suresh Traders, 5000 advance",
  "Lot 5, Ramesh, tamatar, rate 40, buyer Suresh Traders",
  "Lot 7, Sunita Pawar, kanda, rate 30, buyer Patil Fruits",
];

export function renderAuction(root) {
  const offline = !isOnline();
  let lastResult = null;

  function draw() {
    const isOffline = !isOnline();
    root.innerHTML = `
      ${offlineBannerHtml()}
      <section class="glass-card" style="text-align:center">
        <h1>Auction bid</h1>
        <p class="muted">${esc(isOffline ? "Voice needs signal. Type the bid below to save on this phone." : speechSupportMessage())}</p>
        <button class="mic-btn" id="mic-auction" ${isOffline ? "disabled" : ""} aria-label="Hold to speak the auction bid">
          ${isOffline ? "Voice needs signal" : "Hold to speak: auction"}
        </button>
        <p id="live-transcript" class="muted" style="min-height:24px;margin-top:10px"></p>
      </section>

      <div id="auction-say" class="say-banner hidden" role="status" aria-live="polite"></div>
      <div id="readback-slot"></div>

      <section class="glass-card">
        <h2>Type bid</h2>
        <div style="display:flex;gap:8px">
          <input id="auction-input" class="${isOffline ? "offline-input" : ""}" placeholder="Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders">
          <button class="btn" id="auction-submit" type="button">Submit</button>
        </div>
        <div class="chip-row" id="auction-chips"></div>
      </section>

      ${queueCardHtml()}
    `;

    const chips = root.querySelector("#auction-chips");
    SAMPLE_AUCTIONS.forEach((phrase) => {
      const b = document.createElement("button");
      b.className = "chip-btn";
      b.textContent = phrase.slice(0, 34) + "...";
      b.addEventListener("click", () => submitAuction(phrase, 1));
      chips.append(b);
    });

    const input = root.querySelector("#auction-input");
    const submitBtn = root.querySelector("#auction-submit");
    if (isOffline) input.focus();
    const submitCurrentInput = async () => {
      const val = input.value.trim();
      if (!val) return;
      const ok = await submitAuction(val, 1);
      if (ok && root.querySelector("#auction-input")) {
        root.querySelector("#auction-input").value = "";
      }
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submitCurrentInput();
    });
    submitBtn.addEventListener("click", submitCurrentInput);

    attachHoldToTalk(root.querySelector("#mic-auction"), {
      getPrefix: () => root.querySelector("#auction-input")?.value || "",
      onLiveText: (t) => {
        const inp = root.querySelector("#auction-input");
        if (inp) inp.value = t;
        const el = root.querySelector("#live-transcript");
        if (el) el.textContent = t;
      },
      onFinal: (t) => {
        const inp = root.querySelector("#auction-input");
        if (inp) {
          inp.value = t;
          inp.focus();
        }
      },
      onStatus: (msg, isBad) => showBanner(msg, isBad),
    });

    if (lastResult) renderReadback(lastResult);
    bindQueueEvents(root, () => syncQueue().then(draw), draw);
  }

  function showBanner(msg, isBad = false) {
    const b = root.querySelector("#auction-say");
    if (!b) return;
    b.classList.remove("hidden", "bad");
    if (isBad) b.classList.add("bad");
    b.textContent = msg;
  }

  function renderReadback(res) {
    const slot = root.querySelector("#readback-slot");
    if (!slot || !res.lot) return;
    const l = res.lot;
    slot.innerHTML = `
      <section class="glass-card">
        <h2>Read-back · Lot ${esc(l.lot)}</h2>
        <div class="kv-grid">
          <div class="kv-box"><small>Farmer</small><strong>${esc(l.farmer || "Needs selection")}</strong></div>
          <div class="kv-box"><small>Crop</small><strong>${esc(l.crop)}</strong></div>
          <div class="kv-box"><small>Rate</small><strong>${rupees(l.rate)}/kg</strong></div>
          <div class="kv-box"><small>Buyer</small><strong>${esc(l.buyer)}</strong></div>
          <div class="kv-box"><small>Advance</small><strong>${rupees(l.advance)}</strong></div>
          <div class="kv-box"><small>Status</small><strong>${esc(l.status.replace(/_/g, " "))}</strong></div>
        </div>
        <div class="quick-grid">
          <button class="btn btn-sand" id="rb-correct">Correct</button>
          <button class="btn btn-outline" id="rb-again">Say again</button>
        </div>
      </section>
    `;
    slot.querySelector("#rb-correct").addEventListener("click", () => navigate(`/lot/${l.lot}`));
    slot.querySelector("#rb-again").addEventListener("click", () => {
      lastResult = null;
      slot.innerHTML = "";
      showBanner("Hold the button and repeat the lot.", false);
    });
  }

  async function submitAuction(text, conf) {
    if (!isOnline()) {
      queueEntry("a", text);
      draw();
      showBanner("Saved on this phone. Will send when signal returns.", false);
      return true;
    }
    try {
      const r = await api.auction(text, conf);
      lastResult = r;
      const isBad = ["repeat", "unmatched", "needs_review"].includes(r.status);
      showBanner(r.say + (r.status === "needs_review" ? " Check Review tab." : ""), isBad);
      speak(r.say);
      renderReadback(r);
      return r.status !== "repeat";
    } catch {
      queueEntry("a", text);
      draw();
      showBanner("No signal: saved on this phone.", true);
      return true;
    }
  }

  draw();
}

