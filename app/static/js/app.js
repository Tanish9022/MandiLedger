import { isOnline, onConnectionChange, setConnection, syncQueue } from "./api.js";
import { initRouter, navigate, registerRoute, renderCurrent } from "./router.js";
import { getLang, getRole, setLang } from "./ui.js";

import { renderWelcome } from "./screens/welcome.js";
import { renderLanguage } from "./screens/language.js";
import { renderRole } from "./screens/role.js";
import { renderHome } from "./screens/home.js";
import { renderAuction } from "./screens/auction.js";
import { renderReview } from "./screens/review.js";
import { renderLedger } from "./screens/ledger.js";
import { renderWeigh } from "./screens/weigh.js";
import { renderWeighHistory } from "./screens/weigh_history.js";
import { renderFarmer } from "./screens/farmer.js";
import { renderLot } from "./screens/lot.js";
import { renderSettings } from "./screens/settings.js";

const NAV_BY_ROLE = {
  agent: [
    { href: "#/home", label: "Home", icon: "M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
    { href: "#/auction", label: "Auction", icon: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zm-6 9a6 6 0 0 0 12 0M12 18v3" },
    { href: "#/review", label: "Review", icon: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" },
    { href: "#/ledger", label: "Ledger", icon: "M4 5h16M4 12h16M4 19h10" },
    { href: "#/settings", label: "Settings", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.9 4a7.7 7.7 0 0 0-.1-1l2-1.5-2-3.4-2.3.9a7.3 7.3 0 0 0-1.7-1l-.3-2.5h-4l-.3 2.5a7.3 7.3 0 0 0-1.7 1l-2.3-.9-2 3.4 2 1.5a7.7 7.7 0 0 0 0 2l-2 1.5 2 3.4 2.3-.9a7.3 7.3 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7.3 7.3 0 0 0 1.7-1l2.3.9 2-3.4-2-1.5c.1-.3.1-.7.1-1z" },
  ],
  weighman: [
    { href: "#/weigh", label: "Weigh", icon: "M6 7h12l2 12H4L6 7zm3 0a3 3 0 0 1 6 0" },
    { href: "#/weigh-history", label: "History", icon: "M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
    { href: "#/settings", label: "Settings", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  ],
  farmer: [
    { href: "#/farmer", label: "My Hisaab", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0" },
    { href: "#/settings", label: "Settings", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  ],
};

function updateBottomNav(path) {
  const nav = document.getElementById("bottom-nav");
  if (!nav) return;
  if (["/welcome", "/language", "/role"].includes(path)) {
    nav.classList.add("hidden");
    nav.innerHTML = "";
    return;
  }
  const role = getRole() || "agent";
  const items = NAV_BY_ROLE[role] || NAV_BY_ROLE.agent;
  nav.classList.remove("hidden");
  nav.innerHTML = items.map((item) => {
    const active = path === item.href.slice(1) ? "active" : "";
    return `<a class="nav-item ${active}" href="${item.href}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${item.icon}"/></svg><span>${item.label}</span></a>`;
  }).join("");
}

function initConnectionBanner() {
  const pill = document.getElementById("conn-pill");
  onConnectionChange(({ mode, text }) => {
    if (!pill) return;
    if (mode === "hidden") {
      pill.classList.add("hidden");
      return;
    }
    pill.classList.remove("hidden", "online", "offline", "syncing");
    pill.classList.add(mode);
    pill.textContent = text || (mode === "online" ? "Online" : "No signal: saving on this phone");
  });

  window.addEventListener("offline", () => {
    setConnection(false, "offline", "No signal: saving on this phone");
    renderCurrent();
  });
  window.addEventListener("online", async () => {
    await syncQueue();
    renderCurrent();
  });

  if (!isOnline()) {
    setConnection(false, "offline", "No signal: saving on this phone");
  }
}

const langSel = document.getElementById("lang");
if (langSel) {
  langSel.value = getLang();
  langSel.addEventListener("change", (e) => {
    setLang(e.target.value);
    renderCurrent();
  });
}

registerRoute("/welcome", renderWelcome);
registerRoute("/language", renderLanguage);
registerRoute("/role", renderRole);
registerRoute("/home", renderHome);
registerRoute("/auction", renderAuction);
registerRoute("/review", renderReview);
registerRoute("/ledger", renderLedger);
registerRoute("/weigh", renderWeigh);
registerRoute("/weigh-history", renderWeighHistory);
registerRoute("/farmer", renderFarmer);
registerRoute(/^\/lot\/(?<id>[^/]+)$/, renderLot);
registerRoute("/settings", renderSettings);

initConnectionBanner();

if (!window.location.hash) {
  const role = getRole();
  if (!role) navigate("/welcome");
  else if (role === "weighman") navigate("/weigh");
  else if (role === "farmer") navigate("/farmer");
  else navigate("/home");
}

initRouter(document.getElementById("app"), updateBottomNav);

