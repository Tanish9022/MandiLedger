# MandiLedger — Live Demonstration Runbook

This runbook provides the exact operational steps, sample inputs, expected `Decimal` settlement outputs, and fallback procedures for a reproducible 3-minute live demo.

---

## 1. Startup & Clean Demo Preparation

1. Start the application via Docker Compose:
   ```bash
   docker compose up --build -d
   ```
2. Verify health:
   ```bash
   curl http://localhost:8000/health
   # Expected: {"status":"ok","database":"ok"}
   ```
3. Open **Google Chrome** at `http://localhost:8000` and perform a hard reload (`Ctrl+Shift+R`).
4. If on onboarding screens: **Start** → **English** → **Agent or Munshi**.
5. Navigate to **Settings** (`#/settings`) → tap **Reset demo** → verify `"Demo reset. Ready for the first lot."`.
6. Navigate to **Home** (`#/home`) → confirm `₹0`, `0 Lots`, `0 Settled`, `0 Waiting`, `0 Review`.

---

## 2. Exact Sample Transaction & Derived Settlement Math

- **Auction Input:** `"Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders, 5000 advance"`
  - Parsed fields: `lot="14"`, `farmer="Ramesh Baramati"`, `crop="Tomato"`, `rate=42.0`, `buyer="Suresh Traders"`, `advance=5000.0`.
- **Weight Input:** `"Lot 14, 18 crate, 340 kilo"` (on `#/weigh?lot=14`, `"Lot 14, "` is pre-filled; append `"18 crate, 340 kilo"`).
  - Parsed fields: `lot="14"`, `crates=18`, `weight=340.0`.
- **Deterministic Settlement (`app/engine.py`: `6%` commission, `₹5/crate` hamali):**
  - Gross = `42 × 340` = **`₹14,280.00`**
  - Commission (`6%`) = `14,280 × 0.06` = **`-₹856.80`**
  - Hamali (`₹5 × 18`) = **`-₹90.00`**
  - Advance = **`-₹5,000.00`**
  - **Farmer Net Payout** = **`₹8,333.20`**
  - **Buyer Bill** = **`₹14,280.00`** (`Suresh Traders` limit `₹50,000`, so `14,280 <= 50,000` -> auto-settles)

---

## 3. Operator Step-by-Step Checklist

| Time | Screen | Action | Expected Result |
|---|---|---|---|
| 0:00–1:10 | `#/home` | Show clean dashboard (`₹0`, `0 Lots`). | Forest Green header/nav, Warm Ivory background, `Speak an auction` & `Weigh (0)` visible. |
| 1:10–1:25 | `#/auction` | Tap **Speak an auction**. Press and hold **Hold to speak: auction** (`#mic-auction`) and speak: `"Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders, 5000 advance"`. Release button. | Words appear progressively in `#auction-input` while speaking; pauses do not submit; full editable transcript stays in `#auction-input` on release. |
| 1:25–1:40 | `#/auction` → `#/lot/14` | Tap **Submit** (`#auction-submit`). On `Read-back · Lot 14`, tap **Correct** (`#rb-correct`). | Lot 14 created (`awaiting weight`). `#/lot/14` displays **Record weight for Lot 14**. |
| 1:40–2:00 | `#/weigh?lot=14` | Tap **Record weight for Lot 14**. Confirm `"Lot 14, "` is pre-filled in `#weight-input`. Type `"18 crate, 340 kilo"` (or tap sample chip) and tap **Submit** (`#weight-submit`). | `Read-back · Lot 14` shows `18 crates · 340 kg · Status: settled` and **View Patti & Bill**. |
| 2:00–2:20 | `#/lot/14` | Tap **View Patti & Bill**. Point to Patti breakdown and **Share on WhatsApp** link. | Timeline shows `Bid → Weighed → Settled`; Gross `₹14,280`, Commission `-₹856.80`, Hamali `-₹90`, Advance `-₹5,000`, Pay farmer `₹8,333.20`; `wa.me` link ready. |
| 2:20–2:35 | `#/ledger` & `#/review` | Tap **Ledger** in bottom nav; briefly tap **Review** to explain exception handling. | `Suresh Traders` credit bar shows `₹14,280 / ₹50,000`; `Settled lots (1)` lists Lot 14 with **Export CSV**. |
| 2:35–3:00 | `#/home` | Return to **Home** for closing summary. | Dashboard shows `₹8,333.20`, `1 Lots`, `1 Settled`, `0 Waiting`, `0 Review`. |

---

## 4. Microphone Failure Fallback Plan

If Chrome's microphone is blocked, noisy, or offline during the live demo:
1. Do **not** debug browser permissions on stage.
2. Immediately tap the first sample chip on `#/auction` (`"Lot 14, Ramesh Baramati, tamatar, rate 42 rupees, buyer Suresh Traders, 5000 advance"`), or type directly into `#auction-input` and tap **Submit**.
3. Continue seamlessly from `#/lot/14` → **Record weight for Lot 14** → `#/weigh` sample chip `"Lot 14, 18 crate, 340 kilo"`.

---

## 5. Pre-Demo Troubleshooting Checklist

- **Container not running:** Run `docker compose up -d` and check `docker compose ps`.
- **Microphone button shows "Mic problem" or "Speech service needs internet":** Verify you are on `http://localhost:8000` (not a non-HTTPS LAN IP) in **Google Chrome**, with an active internet connection for Chrome's `SpeechRecognition` service and mic access allowed.
- **Old JS served by Service Worker:** Press `Ctrl+Shift+R` in Chrome to activate the latest `sw.js` cache.
- **Leftover lots from practice runs:** Go to **Settings → Reset demo** before presenting.
