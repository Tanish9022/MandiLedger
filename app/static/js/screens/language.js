import { navigate } from "../router.js";
import { setLang } from "../ui.js";

const LANGS = [
  { code: "mr-IN", title: "मराठी", sub: "Marathi" },
  { code: "hi-IN", title: "हिन्दी", sub: "Hindi" },
  { code: "en-IN", title: "English", sub: "Indian English" },
];

export function renderLanguage(root) {
  root.innerHTML = `
    <section class="glass-card">
      <h1>Choose language</h1>
      <p class="muted">Used for voice recognition and spoken read-back.</p>
    </section>
    ${LANGS.map((l) => `
      <button class="choice-card" data-lang="${l.code}">
        <strong>${l.title}</strong>
        <span>${l.sub}</span>
      </button>
    `).join("")}
  `;
  root.querySelectorAll("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-lang");
      setLang(code);
      const sel = document.getElementById("lang");
      if (sel) sel.value = code;
      navigate("/role");
    });
  });
}

