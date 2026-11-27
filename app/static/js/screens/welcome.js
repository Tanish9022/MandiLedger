import { navigate } from "../router.js";

export function renderWelcome(root) {
  root.innerHTML = `
    <section class="hero-card" style="text-align:center;padding:30px 20px">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" style="margin-bottom:10px">
        <rect width="64" height="64" rx="18" fill="rgba(255,255,255,0.18)"/>
        <path d="M18 44c0-16 12-28 28-28-2 18-14 28-28 28zm6-6c6-6 12-10 18-16" stroke="#EAF4E4" stroke-width="4" stroke-linecap="round" fill="none"/>
      </svg>
      <h1 style="color:#FFFFFF;margin-bottom:8px">MandiLedger</h1>
      <p style="font-size:18px;opacity:0.95;margin-bottom:20px">Speak the trade. The ledger does the maths.</p>
      <button class="btn btn-sand btn-full" id="start-btn">Start</button>
    </section>
    <section class="glass-card">
      <h2>Built for the mandi floor</h2>
      <p class="muted">No guessing, no lost slips. Works in Marathi, Hindi, and English — even when mobile signal drops.</p>
    </section>
  `;
  root.querySelector("#start-btn").addEventListener("click", () => navigate("/language"));
}

