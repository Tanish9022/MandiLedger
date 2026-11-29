# MandiLedger — Three-Minute Hackathon Demonstration Script

**Target Duration:** 3:00 (approx. 385 spoken words)  
**Mode:** Spoken lines in plain text; stage directions in `[square brackets]`

---

### 0:00–0:25 — Opening and Problem
`[Show Home Dashboard #/home]`

Every morning across Indian agricultural mandis, produce is auctioned in seconds—first at the auction floor, then weighed at the scale, and finally settled by a *munshi* calculating gross value, commission, *hamali*, and farmer advances on paper slips. Because auction bids and weights happen separately, lots get mismatched, deductions are miscalculated, and neither the farmer nor the agent has a clean, traceable digital record.

### 0:25–0:45 — Market Opportunity
`[Stay on #/home]`

Agriculture and allied sectors contribute roughly 16 to 18 percent of India's Gross Value Added and support about 46 percent of our workforce. Across the country, there are around 6,900 to 7,200 regulated APMC mandis—and while over 1,650 are connected to e-NAM, thousands of traditional market yards and commission agents still run daily floor operations manually. They don't need complex enterprise software; they need something as fast as speaking.

### 0:45–1:10 — Our Solution
`[Point to Speak an auction and Weigh buttons]`

That's why we built **MandiLedger**—a voice-first mandi operations and settlement ledger. The agent speaks the auction bid, the weighman speaks the crate count and weight, and a deterministic accounting engine matches the lot, validates buyer credit limits, and generates the farmer *patti*, buyer bill, and digital ledger in seconds.

### 1:10–2:35 — Live Product Demonstration
`[Tap "Speak an auction" -> #/auction]`

Let's run a live trade. I'll press and hold the microphone button and speak naturally—even pausing between details:

`[Press and hold #mic-auction; speak with brief natural pauses]`
*"Lot 14... Ramesh Baramati... tamatar... rate 42... buyer Suresh Traders... 5000 advance."*
`[Release #mic-auction — point to live transcript retained in #auction-input]`

*(Fallback if mic is blocked or noisy: click the first sample chip or type into `#auction-input`.)*

Notice two things: the words appeared progressively in the input box while I was speaking, and my pauses didn't cut off the recording. Everything stays editable before I tap **Submit**.

`[Tap #auction-submit -> Read-back card appears -> Tap "Correct" -> #/lot/14]`

Lot 14 is created and waiting for weight. Right from the lot screen, I tap **Record weight for Lot 14**.

`[Tap "Record weight for Lot 14" -> #/weigh?lot=14 (pre-filled with "Lot 14, ")]`

It pre-fills Lot 14. Now I'll enter the scale reading: 18 crates, 340 kilos, and submit.

`[Type "18 crate, 340 kilo" (or use sample chip) -> Tap #weight-submit -> Tap "View Patti & Bill"]`

Instantly, Lot 14 is matched and settled: ₹14,280 gross, minus ₹856.80 commission, ₹90 *hamali*, and ₹5,000 advance—paying the farmer **₹8,333.20**, with a ₹14,280 buyer bill and one-tap **WhatsApp share**.

`[Tap "Ledger" in bottom nav -> #/ledger]`

In the **Ledger**, Suresh Traders' credit bar updates automatically, and the settled lot is ready for **CSV export**. And if a farmer name is ambiguous, a buyer exceeds credit, or a weight arrives before its auction, the **Review** tab holds it safely—never guessing.

### 2:35–2:50 — Technology and Differentiation
`[Show #/ledger or #/review]`

Under the hood, MandiLedger runs a **FastAPI** backend with **SQLite** persistence and a lightweight **Vanilla JavaScript PWA** with offline queuing. Crucially, no LLM ever touches the money—all settlement maths runs through a deterministic `Decimal` engine.

### 2:50–3:00 — Impact and Closing
`[Return to #/home]`

MandiLedger turns spoken mandi floor trades into verified settlements and transparent farmer *pattis*—without slowing down the auction. Thank you.

---

## Pre-Demo Checklist
- [ ] Start Docker container (`docker compose up -d`) and verify `GET http://localhost:8000/health` returns `200 OK`.
- [ ] Open `http://localhost:8000` in **Google Chrome** (hard-reload `Ctrl+Shift+R` if updated).
- [ ] Go to **Settings → Reset demo** so the ledger starts clean (`0 Lots`).
- [ ] Confirm language is set to **English** (`en-IN`) and role is **Agent or Munshi**.
- [ ] Test Chrome microphone permission once on `#/auction`, or keep `#auction-input` and sample chips ready as instant typed fallback.

## Sources for Market Statistics
1. **Agriculture GVA & Workforce Share (~16%–18.2% of GVA, ~46.1% workforce):** Economic Survey 2024–25 / Press Information Bureau (PIB), Ministry of Agriculture & Farmers Welfare.
2. **Regulated APMC Mandis (~6,900–7,200 total) & e-NAM Integration (1,656 mandis as of early 2026):** Ministry of Agriculture & Farmers Welfare / National Academy of Agricultural Research Management (NAARM) / PIB e-NAM updates.
