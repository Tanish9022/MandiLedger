import { navigate } from "../router.js";
import { setRole } from "../ui.js";

const ROLES = [
  { id: "agent", title: "Agent or Munshi", sub: "Run auctions, review issues, settle patti & bills", next: "/home" },
  { id: "weighman", title: "Weighman", sub: "Record crate counts and weights at the scale", next: "/weigh" },
  { id: "farmer", title: "Farmer", sub: "Check my hisaab, patti breakdown, and payouts", next: "/farmer" },
];

export function renderRole(root) {
  root.innerHTML = `
    <section class="glass-card">
      <h1>Choose your role</h1>
      <p class="muted">You can switch roles anytime in Settings.</p>
    </section>
    ${ROLES.map((r) => `
      <button class="choice-card" data-role="${r.id}" data-next="${r.next}">
        <strong>${r.title}</strong>
        <span>${r.sub}</span>
      </button>
    `).join("")}
  `;
  root.querySelectorAll("[data-role]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setRole(btn.getAttribute("data-role"));
      navigate(btn.getAttribute("data-next"));
    });
  });
}

