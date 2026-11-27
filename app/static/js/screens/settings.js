import { api } from "../api.js";
import { navigate } from "../router.js";
import { esc, getLang, getRole, setLang } from "../ui.js";
import { speechSupportMessage } from "../voice.js";

export async function renderSettings(root) {
  let sttText = "key not set, using browser speech recognition";
  try {
    const info = await api.speechStatus();
    if (info && info.message) sttText = info.message;
  } catch {
    // Offline or unreachable
  }

  root.innerHTML = `
    <section class="glass-card">
      <h1>Settings</h1>
      <label for="set-lang" style="display:block;font-weight:600;margin-top:8px">Language</label>
      <select id="set-lang">
        <option value="mr-IN">मराठी</option>
        <option value="hi-IN">हिन्दी</option>
        <option value="en-IN">English</option>
      </select>
      <div style="margin-top:14px">
        <p class="muted">Current role: <strong>${esc(getRole() || "agent")}</strong></p>
        <button class="btn btn-sand btn-full" id="switch-role">Switch role</button>
      </div>
    </section>

    <section class="glass-card">
      <h2>Speech &amp; sensitivity</h2>
      <p class="muted">${esc(sttText)}</p>
      <p class="muted">${esc(speechSupportMessage())}</p>
      <p class="muted">Confidence below 80% is never guessed — the ledger asks you to repeat.</p>
    </section>

    <section class="glass-card">
      <h2>Demo controls</h2>
      <div id="reset-say" class="say-banner hidden" role="status" aria-live="polite"></div>
      <button class="btn btn-terracotta btn-full" id="reset-demo">Reset demo</button>
    </section>
  `;

  const sel = root.querySelector("#set-lang");
  sel.value = getLang();
  sel.addEventListener("change", (e) => {
    setLang(e.target.value);
    const headerSel = document.getElementById("lang");
    if (headerSel) headerSel.value = e.target.value;
  });

  root.querySelector("#switch-role").addEventListener("click", () => navigate("/role"));
  root.querySelector("#reset-demo").addEventListener("click", async () => {
    await api.reset();
    const b = root.querySelector("#reset-say");
    b.classList.remove("hidden");
    b.textContent = "Demo reset. Ready for the first lot.";
  });
}

