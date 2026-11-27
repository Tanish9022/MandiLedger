import { isOnline, removeQueued } from "./api.js";
import { loadQueue } from "./queue.js";

const LANG_KEY = "ml_lang";
const ROLE_KEY = "ml_role";

export function getLang() {
  try {
    return localStorage.getItem(LANG_KEY) || "mr-IN";
  } catch {
    return "mr-IN";
  }
}

export function setLang(lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export function getRole() {
  try {
    return localStorage.getItem(ROLE_KEY) || "";
  } catch {
    return "";
  }
}

export function setRole(role) {
  try {
    localStorage.setItem(ROLE_KEY, role);
  } catch {
    // Ignore storage errors
  }
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]
  ));
}

export function rupees(val) {
  const n = Number(val || 0);
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function cropEmoji(crop) {
  const c = String(crop || "").toLowerCase();
  if (c.includes("tomato")) return "🍅";
  if (c.includes("onion")) return "🧅";
  if (c.includes("potato")) return "🥔";
  return "🌾";
}

export function statusChip(status) {
  const label = String(status || "").replace(/_/g, " ");
  return `<span class="tag ${esc(status)}">${esc(label)}</span>`;
}

export function offlineBannerHtml() {
  if (isOnline()) return "";
  const lang = getLang();
  const copy = lang === "mr-IN"
    ? "सिग्नल नाही. नोंदी या फोनवर सुरक्षित आहेत. सिग्नल आल्यावर हिशोब होईल."
    : lang === "hi-IN"
      ? "सिग्नल नहीं है। एंट्री इसी फोन में सुरक्षित हैं। सिग्नल आने पर हिसाब होगा।"
      : "Your entries are saved on this phone. Nothing is settled until the signal returns.";
  return `
    <div class="glass-card offline-banner" role="status">
      <h3>No signal</h3>
      <p>${esc(copy)}</p>
    </div>
  `;
}

export function queueCardHtml() {
  const q = loadQueue();
  if (!q.length) return "";
  const canSend = isOnline();
  return `
    <section class="glass-card">
      <div class="lot-title">
        <h2>Waiting to send (${q.length})</h2>
        <button class="btn" id="sync-now-btn" ${canSend ? "" : "disabled"}>Send now</button>
      </div>
      <div class="queue-list">
        ${q.map((item) => `
          <div class="lot-row">
            <div class="lot-body">
              <div class="lot-title">
                <span>${esc(item.time)} · ${item.kind === "w" ? "Weight" : "Auction"}</span>
                <span class="tag ${item.status === "failed" ? "failed" : "queued"}">${esc(item.status)}</span>
              </div>
              <p style="margin:4px 0">${esc(item.text)}</p>
              ${item.error ? `<p class="muted">${esc(item.error)}</p>` : ""}
            </div>
            <button class="btn btn-outline" data-del-q="${esc(item.id)}" aria-label="Delete queued entry">Delete</button>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

export function bindQueueEvents(root, onSync, onRefresh) {
  root.querySelectorAll("[data-del-q]").forEach((btn) => {
    btn.addEventListener("click", () => {
      removeQueued(btn.getAttribute("data-del-q"));
      if (onRefresh) onRefresh();
    });
  });
  const syncBtn = root.querySelector("#sync-now-btn");
  if (syncBtn && onSync) {
    syncBtn.addEventListener("click", onSync);
  }
}

export function noSignalScreenHtml() {
  return `
    <section class="glass-card" style="text-align:center;padding:28px 18px">
      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true" style="margin-bottom:10px">
        <circle cx="36" cy="36" r="34" fill="#D9C7A5"/>
        <path d="M18 46c10-10 26-10 36 0M24 52c7-7 17-7 24 0M36 58h.01" stroke="#2A2014" stroke-width="4" stroke-linecap="round" fill="none"/>
        <line x1="16" y1="16" x2="56" y2="56" stroke="#B5523B" stroke-width="5" stroke-linecap="round"/>
      </svg>
      <h1>No signal</h1>
      <p class="muted">Connect to mobile data or Wi-Fi to load today's ledger.</p>
      <button class="btn btn-full" id="retry-conn-btn">Try again</button>
    </section>
  `;
}

