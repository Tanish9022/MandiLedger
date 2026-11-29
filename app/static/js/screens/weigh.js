import { api, isOnline, queueEntry, syncQueue } from "../api.js";
import {
  bindQueueEvents,
  cropEmoji,
  esc,
  offlineBannerHtml,
  queueCardHtml,
  rupees,
} from "../ui.js";
import { attachHoldToTalk, speak, speechSupportMessage } from "../voice.js";

const SAMPLE_WEIGHTS = [
  "Lot 14, 18 crate, 340 kilo",
  "Lot 99, 5 crate, 100 kilo",
  "Lot 7, 10 crate, 200 kilo",
  "Lot 5, 12 crate, 250 kilo",
];

export async function renderWeigh(root) {
  let state = { lots: [] };
  if (isOnline()) {
    try {
      state = await api.state();
    } catch {
      // Fallback to offline mode
    }
  }

  const queryStr = (window.location.hash.split("?")[1] || "");
  const initialLot = new URLSearchParams(queryStr).get("lot") || "";
  let prefillText = initialLot ? `Lot ${initialLot}, ` : "";
  let lastRes = null;

  function draw() {
    const isOffline = !isOnline();
    const openLots = (state.lots || []).filter((l) => !l.weight && !l.cancelled);

    root.innerHTML = `
      ${offlineBannerHtml()}
      <section class="glass-card" style="text-align:center">
        <h1>Weighing scale</h1>
        <p class="muted">${esc(isOffline ? "Voice needs signal. Type the weight below." : speechSupportMessage())}</p>
        <button class="mic-btn weight" id="mic-weight" ${isOffline ? "disabled" : ""} aria-label="Hold to speak the weight">
          ${isOffline ? "Voice needs signal" : "Hold to speak: weight"}
        </button>
      </section>

      <div id="weigh-say" class="say-banner hidden" role="status" aria-live="polite"></div>
      <div id="weigh-readback"></div>

      <section class="glass-card">
        <h2>Type weight</h2>
        <div style="display:flex;gap:8px">
          <input id="weight-input" class="${isOffline ? "offline-input" : ""}" placeholder="Lot 14, 18 crate, 340 kilo">
          <button class="btn" id="weight-submit" type="button">Submit</button>
        </div>
        <div class="chip-row" id="weight-chips"></div>
      </section>

      ${queueCardHtml()}

      <section class="glass-card">
        <h2>Open lots awaiting weight (${openLots.length})</h2>
        ${openLots.length ? openLots.map((l) => `
          <div class="lot-row" data-prefill-lot="${esc(l.lot)}" style="cursor:pointer" title="Tap to select Lot ${esc(l.lot)}">
            <div class="emoji-tile">${cropEmoji(l.crop)}</div>
            <div class="lot-body">
              <div class="lot-title"><span>Lot ${esc(l.lot)} · ${esc(l.crop)}</span><span>${rupees(l.rate)}/kg</span></div>
              <div class="lot-meta">${esc(l.farmer || "Farmer pending")} · ${esc(l.buyer)} · Tap to weigh</div>
            </div>
          </div>
        `).join("") : `<p class="muted">No open lots waiting for weight. Ask the agent to record an auction first.</p>`}
      </section>
    `;

    const chips = root.querySelector("#weight-chips");
    SAMPLE_WEIGHTS.forEach((phrase) => {
      const b = document.createElement("button");
      b.className = "chip-btn";
      b.textContent = phrase;
      b.addEventListener("click", () => submitWeight(phrase, 1));
      chips.append(b);
    });

    const input = root.querySelector("#weight-input");
    const submitBtn = root.querySelector("#weight-submit");
    if (prefillText && !input.value) {
      input.value = prefillText;
      prefillText = "";
    }
    if (isOffline || input.value) input.focus();
    root.querySelectorAll("[data-prefill-lot]").forEach((row) => {
      row.addEventListener("click", () => {
        input.value = `Lot ${row.getAttribute("data-prefill-lot")}, `;
        input.focus();
      });
    });
    const submitCurrentWeight = async () => {
      const val = input.value.trim();
      if (!val) return;
      const ok = await submitWeight(val, 1);
      if (ok && root.querySelector("#weight-input")) {
        root.querySelector("#weight-input").value = "";
      }
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submitCurrentWeight();
    });
    submitBtn.addEventListener("click", submitCurrentWeight);

    attachHoldToTalk(root.querySelector("#mic-weight"), {
      getPrefix: () => root.querySelector("#weight-input")?.value || "",
      onLiveText: (t) => {
        const inp = root.querySelector("#weight-input");
        if (inp) inp.value = t;
      },
      onFinal: (t) => {
        const inp = root.querySelector("#weight-input");
        if (inp) {
          inp.value = t;
          inp.focus();
        }
      },
      onStatus: (msg, isBad) => showBanner(msg, isBad),
    });

    if (lastRes) renderReadback(lastRes);
    bindQueueEvents(root, () => syncQueue().then(() => renderWeigh(root)), draw);
  }

  function showBanner(msg, isBad = false) {
    const b = root.querySelector("#weigh-say");
    if (!b) return;
    b.classList.remove("hidden", "bad");
    if (isBad) b.classList.add("bad");
    b.textContent = msg;
  }

  function renderReadback(res) {
    const slot = root.querySelector("#weigh-readback");
    if (!slot) return;
    if (res.status === "unmatched") {
      slot.innerHTML = `
        <section class="glass-card">
          <h2>Unmatched weight</h2>
          <p class="muted">This weight was saved in Unmatched Weights.</p>
          <a class="btn btn-sand btn-full" href="#/review">Go to Review</a>
        </section>
      `;
      return;
    }
    if (!res.lot) return;
    const l = res.lot;
    const nextHref = l.status === "needs_review" ? "#/review" : `#/lot/${encodeURIComponent(l.lot)}`;
    const nextLabel = l.status === "needs_review" ? "Go to Review" : "View Patti & Bill";
    slot.innerHTML = `
      <section class="glass-card">
        <h2>Read-back · Lot ${esc(l.lot)}</h2>
        <p>${esc(l.crates)} crates · ${esc(l.weight)} kg · Status: <strong>${esc(l.status.replace(/_/g, " "))}</strong></p>
        <a class="btn btn-full" href="${nextHref}">${nextLabel}</a>
      </section>
    `;
  }

  async function submitWeight(text, conf) {
    if (!isOnline()) {
      queueEntry("w", text);
      draw();
      showBanner("Saved on this phone. Will send when signal returns.", false);
      return true;
    }
    try {
      const r = await api.weight(text, conf);
      lastRes = r;
      const isBad = ["repeat", "unmatched", "needs_review"].includes(r.status);
      showBanner(r.say, isBad);
      speak(r.say);
      state = await api.state();
      draw();
      showBanner(r.say, isBad);
      renderReadback(r);
      return r.status !== "repeat";
    } catch {
      queueEntry("w", text);
      draw();
      showBanner("No signal: saved on this phone.", true);
      return true;
    }
  }

  draw();
}

