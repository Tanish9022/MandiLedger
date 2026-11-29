# MandiLedger — Current State Audit

**Audit Date:** 2026-11-29  
**Method:** Complete source code inspection + automated test execution  
**Test Results:** 16/16 Python tests PASS, 3/3 Node.js tests PASS  
**Docker Runtime:** UNVERIFIED (sandbox restriction)

---

## 1. Project Overview

MandiLedger is a voice-first mandi (Indian agricultural market yard) operations platform. It enables commission agents, clerks (munshis), weighmen, and farmers to record auction bids and weights via push-to-talk voice or typed input, with deterministic Decimal-based settlement calculations.

**Hackathon Context:** Scaler × Wispr Flow "India Runs on Voice" hackathon, Track 4 (Small Businesses — voice-driven bookkeeping). Wispr Flow is an OS-level dictation tool (types wherever your cursor is), NOT an in-app speech API. The MandiLedger app uses browser Web Speech API independently. Wispr Flow's relevance is as a **development tool** used to build the project by voice, and as a demonstration that voice-first UX can transform small-business workflows. See §15 for full hackathon analysis.

---

## 2. Architecture Summary

```
┌───────────────────────────────────────────────────────────────────────┐
│ Browser PWA (app/static/)                                             │
│  index.html → app.js (SPA bootstrap, hash-based routing)              │
│  12 screen modules: welcome, language, role, home, auction, review,   │
│    ledger, weigh, weigh_history, farmer, lot, settings                 │
│  voice.js: Web Speech API (SpeechRecognition + speechSynthesis)       │
│  queue.js: localStorage offline queue (ml_offline_queue_v1)           │
│  api.js: fetch-based HTTP client with offline detection & sync        │
│  sw.js + manifest.webmanifest: cache-first PWA shell                  │
│  styles.css: mobile-first 440px glassmorphism, dark mode              │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ REST / JSON (no auth)
┌───────────────────────────────▼───────────────────────────────────────┐
│ FastAPI Backend (app/main.py, 92 lines)                               │
│  8 endpoints + static mount                                           │
│  Pydantic models: Speech, Command, Confirm, Assign                    │
├───────────────────────────────────────────────────────────────────────┤
│ Domain Logic                                                          │
│  parser.py (182 lines): regex extraction, words_to_digits (En/Hi/Mr)  │
│  engine.py (19 lines): Decimal settle() with ROUND_HALF_UP            │
│  speech.py (46 lines): STTProvider protocol, browser fallback         │
│  ledger.py (483 lines): SQLite CRUD, caching, commands, slips         │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ sqlite3
┌───────────────────────────────▼───────────────────────────────────────┐
│ SQLite (MANDI_DB_PATH or /data/mandi.db or ./data/mandi.db)          │
│ Tables: lots (JSON blob), buyers, unmatched (JSON blob),              │
│         audit, undo_stack (JSON snapshot)                             │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 3. Complete Directory Structure

```
MandiLedger/                           # Project root
├── .gitignore                         # 49B — git exclusions (note: has stray `{app/` syntax error on L6)
├── Dockerfile                         # 200B — python:3.12-slim, uvicorn CMD
├── README.md                          # 2662B — setup/demo/limits documentation (partially outdated)
├── docker-compose.yml                 # 141B — port 8000, mandi_data:/data volume
├── requirements.txt                   # 35B  — fastapi==0.115.0, uvicorn==0.30.6
├── app/
│   ├── __init__.py                    # 0B
│   ├── engine.py                      # 872B  — deterministic settlement (Decimal)
│   ├── ledger.py                      # 18071B — SQLite-backed lot/buyer/audit management
│   ├── main.py                        # 1960B — FastAPI app + 8 REST endpoints
│   ├── parser.py                      # 11850B — multilingual voice transcript parser
│   ├── speech.py                      # 1509B — pluggable STT provider architecture
│   └── static/
│       ├── index.html                 # 1653B — PWA shell (single <main id="app">)
│       ├── manifest.webmanifest       # 734B  — PWA install metadata
│       ├── styles.css                 # 12156B — mobile-first glassmorphic CSS
│       ├── sw.js                      # 1584B — service worker (cache-first)
│       └── js/
│           ├── api.js                 # 3535B — HTTP client + connection mgmt + offline sync
│           ├── app.js                 # 4871B — SPA init, routing, bottom nav
│           ├── queue.js               # 1405B — localStorage offline queue
│           ├── router.js              # 1272B — hash-based SPA router
│           ├── ui.js                  # 4508B — esc(), rupees(), statusChip(), queue cards
│           ├── voice.js               # 2722B — Web Speech API attachHoldToTalk
│           └── screens/
│               ├── auction.js         # 5219B — auction entry (voice + type + samples)
│               ├── farmer.js          # 4664B — farmer dashboard (dropdown, NO auth)
│               ├── home.js            # 4095B — agent dashboard (KPIs, recent lots)
│               ├── language.js        # 1018B — language picker (mr-IN, hi-IN, en-IN)
│               ├── ledger.js          # 2986B — buyer credit + settled lots + CSV export
│               ├── lot.js             # 4914B — lot detail, patti/bill, rate edit, cancel
│               ├── review.js          # 4192B — review exceptions + unmatched weights
│               ├── role.js            # 1085B — role picker (agent, weighman, farmer)
│               ├── settings.js        # 2275B — language, role switch, STT info, demo reset
│               ├── weigh.js           # 4720B — weight entry (voice + type + samples)
│               ├── weigh_history.js   # 2000B — weigh history list
│               └── welcome.js         # 1123B — welcome/landing screen
└── tests/
    ├── __init__.py                    # 0B
    ├── test_ledger.py                 # 6796B — 16 Python unit tests
    └── test_queue.mjs                 # 1565B — 3 Node.js queue tests
```

**Total:** 5 Python backend files, 1 HTML, 1 CSS, 1 service worker, 1 manifest, 18 JavaScript files, 2 test files, 4 config files. Compact, well-scoped codebase (~800 lines backend, ~600 lines JS screens).

---

## 4. Backend Audit

### 4.1 API Endpoints (app/main.py)

| Method | Path | Pydantic Model | Behavior | Status |
|--------|------|----------------|----------|--------|
| `GET` | `/api/state` | — | Returns ALL lots (with slips if settled), unmatched, buyers, audit, stt info | Fully implemented |
| `GET` | `/api/speech/status` | — | Returns `{configured, message}` for STT key | Fully implemented |
| `GET` | `/api/export.csv` | — | CSV download of settled lots | Fully implemented |
| `POST` | `/api/auction` | `Speech{text, confidence}` | Parses auction, creates lot, checks duplicates/ambiguity | Fully implemented |
| `POST` | `/api/weight` | `Speech{text, confidence}` | Parses weight, matches lot or queues unmatched | Fully implemented |
| `POST` | `/api/command` | `Command{text, confidence}` | Processes undo/cancel/rate-change | Fully implemented |
| `POST` | `/api/confirm` | `Confirm{lot, farmer, approve}` | Resolves farmer ambiguity, credit approval | Fully implemented |
| `POST` | `/api/assign` | `Assign{index, lot}` | Assigns unmatched weight to lot | Fully implemented |
| `POST` | `/api/reset` | — | Wipes ALL tables, re-seeds buyers | Fully implemented |

**Findings:**
- **No `/health` endpoint** — needed for Docker HEALTHCHECK and monitoring.
- **No authentication** on any endpoint. `POST /api/reset` is destructive and unprotected.
- **No input validation beyond types** — Pydantic validates str/float/bool/int types, but no bounds (rate > 0, weight > 0, etc.).
- **Errors return HTTP 200** with `{status: "repeat", say: "..."}` — not standard HTTP error codes.
- **`/api/state` returns entire DB** — no pagination, filtering, or role scoping.
- **Static files mounted last** (`main.py:92`) — correct, falls through to SPA for client routes.

### 4.2 Business Logic (app/ledger.py — 483 lines)

This is the monolithic core. It handles DB init, CRUD, settlement, commands (undo/cancel/rate-change), CSV export, and slip generation.

**Strengths:**
- SQLite persistence with environment-configurable path (`MANDI_DB_PATH`).
- Undo system via full-state snapshots in `undo_stack`.
- Audit trail with timestamps and action descriptions.
- Proper duplicate lot detection.
- Farmer ambiguity detection (multiple name matches → `farmer_ambiguous` issue).
- Credit-limit checking blocks settlement until approved.
- Lot cancellation reverses buyer outstanding correctly.

**Defects identified:**
- **BUG: Credit-limit bypass** (`ledger.py:406-431`): `command("lot X rate Y")` on a settled lot recalculates settlement and updates `buyer.outstanding` without calling `_credit_issue()`. A rate increase could push buyer over credit limit silently.
- **BUG: `assign_unmatched` undo integrity** (`ledger.py:321-331`): Commits `DELETE FROM unmatched` before calling `add_weight()`, which pushes its own undo snapshot. Undoing the weight won't restore the deleted unmatched entry.
- **Global mutable state** (`ledger.py:25-26`): `S = {"lots": {}, "unmatched": [], "audit": []}` and `BUYERS = {}` are module-level dicts mutated by `_sync_cache()`. Unsafe with multiple uvicorn workers.
- **JSON-blob schema** (`ledger.py:62-66`): `lots` and `unmatched` tables store data as `TEXT NOT NULL` JSON. Cannot query by farmer, buyer, status, or date in SQL.
- **Hardcoded domain data**: `FARMERS` (3 entries, `ledger.py:15-19`), `DEFAULT_BUYERS` (2 entries, `ledger.py:20-23`).
- **`init_db()` called twice**: Once at import time (`ledger.py:483`) and once in `main.py:8`.
- **Float-based buyer outstanding**: `buyers.outstanding` stored as SQLite `REAL` and manipulated with Python `float` arithmetic, not Decimal.

### 4.3 Settlement Engine (app/engine.py — 19 lines)

```python
SETTINGS = {"commission_pct": D("6"), "hamali_per_crate": D("5")}

def settle(rate, weight_kg, crates, advance=0, settings=SETTINGS):
    gross = q(rate * weight)        # Decimal
    commission = q(gross * pct/100)  # Decimal
    hamali = q(crates * per_crate)   # Decimal
    net = q(gross - commission - hamali - adv)  # Can go NEGATIVE
```

**Strengths:** Uses `decimal.Decimal` with `ROUND_HALF_UP` to 0.01 precision. Same inputs always produce same outputs.

**Defects:**
- **BUG: Negative `farmer_net`** (`engine.py:17`): No guard when `advance` exceeds net proceeds. `net = q(gross - commission - hamali - adv)` can produce deeply negative values.
- **Hardcoded rates** (`engine.py:5`): `commission_pct: 6` and `hamali_per_crate: 5` are not configurable via DB or environment.
- **No crate charges separation**: Hamali and crate rental are merged into one `hamali_per_crate`.
- **`buyer_bill` is just `gross`**: No buyer-side mandi cess or commission.

### 4.4 Voice Parser (app/parser.py — 182 lines)

**Strengths (impressive for prototype):**
- `words_to_digits()`: Converts English (zero-ninety-nine + hundred/thousand/lakh), Romanized Hindi/Marathi (ek, don, teen... through nabbe/navvad), and Devanagari (शून्य through नव्व्याण्णव, plus compound hundreds एकशे through नऊशे) to digits. Handles scales (सौ, शंभर, हजार, लाख). **182+ number words mapped.**
- Devanagari digit translation: `"०१२३४५६७८९" → "0123456789"` via `str.maketrans`.
- Regex patterns: `LOT`, `RATE`, `BUYER`, `ADV`, `CRATES`, `KILO` — all bilingual (English + Devanagari).
- `CROPS` dict maps 12 aliases (tamatar/tomato/टोमॅटो/टमाटर, kanda/pyaz/onion/कांदा/प्याज, batata/aloo/potato/बटाटा/आलू) to 3 normalized names.
- `match_farmer()`: Exact lowercase match, then first-name fallback.
- `match_buyer()`: Known buyer match, then regex extraction.

**Limitations:**
- Only 3 crops, 3 farmers — not dynamically loaded from DB.
- No fuzzy matching for misspelled/partially-heard names.
- Buyer regex `BUYER` pattern requires explicit "buyer" keyword before the name.
- No support for "quintal" (100 kg) or "mann" (40 kg) units common in mandis.

### 4.5 Speech Provider (app/speech.py — 46 lines)

Defines `STTProvider` Protocol with `transcribe(audio_bytes, language)` → `{text, confidence}`.
- `BrowserFallbackSTTProvider`: Raises `RuntimeError` (placeholder; browser handles STT client-side).
- `ConfiguredSTTProvider`: Raises `NotImplementedError` — **not connected to any external API**.
- `get_provider()`: Checks `STT_API_KEY` env var.
- `status_info()`: Returns whether server STT is configured.

**Status:** Partially implemented. The protocol is clean but no actual server-side transcription works. All speech recognition is browser-side via Web Speech API.

---

## 5. Frontend Audit

### 5.1 SPA Architecture (app/static/js/)

- **Router** (`router.js`): Hash-based (`#/path`), supports string and RegExp patterns, CSS slide-in transitions.
- **12 registered routes** in `app.js:90-101`: `/welcome`, `/language`, `/role`, `/home`, `/auction`, `/review`, `/ledger`, `/weigh`, `/weigh-history`, `/farmer`, `/lot/:id`, `/settings`.
- **Role-based bottom nav** (`app.js:18-35`): Agent (5 tabs), Weighman (3 tabs), Farmer (2 tabs).
- **Connection banner** (`app.js:54-79`): Shows online/offline/syncing status with `aria-live="polite"`.
- **Language selector** in header: `mr-IN`, `hi-IN`, `en-IN`.

### 5.2 Screen-by-Screen Audit

| Screen | Route | Status | Notes |
|--------|-------|--------|-------|
| Welcome | `#/welcome` | Fully implemented | Hero card, "Start" → language picker |
| Language | `#/language` | Fully implemented | 3 language choice cards (मराठी, हिन्दी, English) |
| Role | `#/role` | Fully implemented | 3 role cards with appropriate next routes |
| Home | `#/home` | Fully implemented | Total payout, stat grid (lots/settled/waiting/review), quick actions, recent lots, offline queue |
| Auction | `#/auction` | Fully implemented | Push-to-talk mic, live transcript, typed input, 3 sample chips, read-back card, offline queueing |
| Review | `#/review` | Fully implemented | Needs-confirmation lots (farmer picker chips, credit/buyer approve buttons), unmatched weights (lot assignment dropdown) |
| Ledger | `#/ledger` | Implemented but incomplete | Buyer credit bars + settled lots list + CSV export. Missing: date filtering, payment recording |
| Weigh | `#/weigh` | Fully implemented | Mic button, typed input, 4 sample chips, open lots list, read-back, offline queue |
| Weigh History | `#/weigh-history` | Fully implemented | Lists weighed lots + unmatched queue |
| Farmer | `#/farmer` | Implemented but defective | Public `<select>` dropdown — NO auth. Shows patti text + WhatsApp link. Voice inquiry (`#ask-hisaab`) is a stub — ignores transcript |
| Lot Detail | `#/lot/:id` | Implemented but defective | Shows timeline (Bid→Weighed→Settled), patti breakdown, slip text, WhatsApp share. **Exposes "Update rate" and "Cancel lot" to ALL roles including farmer** |
| Settings | `#/settings` | Partially implemented | Language, role switch, STT status, demo reset. Missing: rate configuration, buyer/farmer management |

### 5.3 Voice Implementation (voice.js)

- `attachHoldToTalk(btn, {onTranscript, onStatus, onLiveText})`: Uses `pointerdown`/`pointerup`/`pointerleave`/`pointercancel`.
- Creates `SpeechRecognition` with `lang = getLang()` and `interimResults = true`.
- Handles errors: "not-allowed" / "service-not-allowed" → suggests using text box.
- `speak(text)`: Uses `window.speechSynthesis` for read-back.
- **Status:** Fully implemented for browser Web Speech API.

### 5.4 Offline Queue (queue.js + api.js)

- `enqueue()`: Adds entry with `{id, kind, text, time, status, error}` to array.
- `saveQueue()`/`loadQueue()`: localStorage key `ml_offline_queue_v1`.
- `syncQueue()` in `api.js:72-112`: Iterates queued items, sends auction/weight API calls, handles retries.
- Queue card rendered in `ui.js:79-106` with delete and "Send now" buttons.
- Used by `auction.js` and `weigh.js` when offline.
- **Status:** Fully implemented and tested (3 Node.js tests pass).

### 5.5 UI/UX Quality

**Strengths:**
- Mobile-first design: `max-width: 440px`, touch targets ≥ 48px, `viewport-fit=cover`.
- Glassmorphism with `backdrop-filter: blur(18px)` and proper borders/shadows.
- Dark mode via `@media(prefers-color-scheme: dark)` with comprehensive variable overrides.
- Accessibility: `focus-visible` outlines, `aria-label`s, `aria-live="polite"`, `role="status"`, `.sr-only` class.
- `prefers-reduced-motion` disables animations.
- Status chips with color coding: green (settled), amber (review/unmatched), sand (waiting), blue (matched), red (failed/cancelled).
- Devanagari font support via `"Noto Sans Devanagari"` in font stack.
- XSS protection: `esc()` function in `ui.js:39-43` escapes `& < > "`.

**Gaps:**
- No `@media print` styles for patti/bills.
- `max-width: 440px` wastes space on tablets/desktops.
- No loading spinners (just text "Loading...").
- `esc()` doesn't escape single quotes (`'`).

---

## 6. Database Audit

### 6.1 Schema (app/ledger.py:60-88)

```sql
CREATE TABLE IF NOT EXISTS lots (
    lot TEXT PRIMARY KEY,
    data TEXT NOT NULL          -- JSON blob
);
CREATE TABLE IF NOT EXISTS buyers (
    name TEXT PRIMARY KEY,
    limit_amt REAL NOT NULL,    -- float, not Decimal
    outstanding REAL NOT NULL   -- float, not Decimal
);
CREATE TABLE IF NOT EXISTS unmatched (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data TEXT NOT NULL          -- JSON blob
);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    action TEXT NOT NULL,
    lot TEXT,
    detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS undo_stack (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    detail TEXT NOT NULL,
    snapshot TEXT NOT NULL      -- Full DB state as JSON
);
```

### 6.2 Issues

- **JSON blobs** in `lots` and `unmatched` prevent SQL-level queries/indexes.
- **No `users`, `farmers`, `crops`, `settings`, `payments`, `disputes` tables.**
- **`REAL` for financial amounts** in `buyers` — floating-point, not integer paise.
- **No foreign keys** enabled (no `PRAGMA foreign_keys = ON`).
- **No WAL mode** (`PRAGMA journal_mode = WAL` would improve concurrent reads).
- **No migrations** framework — just `CREATE TABLE IF NOT EXISTS`.
- **`undo_stack` stores full state snapshots** — O(N²) growth.
- **Persistence works** — verified by `test_sqlite_persists_across_reload_and_exports_csv` test.

---

## 7. Voice Processing Audit

**What works well:**
- Browser Web Speech API provides zero-cost, zero-key speech recognition for Marathi, Hindi, and English.
- `words_to_digits()` is comprehensive and well-tested (12 test cases covering English, Romanized Marathi, Devanagari).
- Regex extraction cleanly handles bilingual patterns (English + Devanagari).
- Confidence threshold (0.80) prevents incorrect automatic entry.
- Typed fallback always available.
- Sample phrase chips provide quick demo/test entry.

**What doesn't work or is limited:**
- Server-side STT (`ConfiguredSTTProvider`) is `NotImplementedError`.
- Farmer voice inquiry (`#ask-hisaab`) ignores the transcript.
- Only 3 crops recognized; can't add new ones without code change.
- Only 3 farmer names for matching.
- No fuzzy name matching for mispronunciation.
- No "quintal" or "mann" weight unit parsing.
- Browser SpeechRecognition requires connectivity (Chrome sends audio to Google).

---

## 8. Accounting Engine Audit

**Verified correct behavior:**
- `settle(42, 340, 18, 5000)` → `{gross: 14280.0, commission: 856.8, hamali: 90.0, advance: 5000.0, farmer_net: 8333.2, buyer_bill: 14280.0}` ✓ (tested)
- Uses `Decimal` throughout with `ROUND_HALF_UP` to 2 decimal places.
- Rate change recalculates settlement and adjusts buyer outstanding (tested).
- Cancellation reverses buyer outstanding (tested).
- Undo reverts rate change correctly (tested).

**Verified defects:**
- Negative `farmer_net` allowed (no guard in `engine.py:17`).
- Credit-limit bypass when changing rate on settled lot (`ledger.py:406-431`).
- Commission and hamali rates hardcoded (`engine.py:5`), not configurable.
- Buyer outstanding uses `float` arithmetic, not `Decimal`.

---

## 9. Farmer & Buyer Workflow Audit

### Farmer Experience
- **Current:** `#/farmer` screen with public `<select>` dropdown listing hardcoded + discovered farmer names.
- **No authentication** — any user selecting "farmer" role can see any farmer's data.
- **Dashboard shows:** Total payout, settled/waiting counts, lot list with inline patti.
- **WhatsApp sharing:** `wa.me/?text=...` deep link (not server-side API).
- **Voice inquiry:** `#ask-hisaab` button is a **stub** — ignores actual speech, always shows same summary.
- **Lot detail:** Navigates to shared `#/lot/:id` which exposes agent-only controls.
- **Missing:** Authentication, registration, isolated API endpoints, transaction history, downloadable receipts, dispute reporting.

### Buyer Experience
- **Current:** Buyer names and credit limits displayed in `#/ledger` with progress bars.
- **Default buyers** seeded: `Suresh Traders` (limit 50000, outstanding 0) and `Patil Fruits` (limit 15000, outstanding 12000).
- **Missing:** No buyer management UI/API (add, edit, delete, record payments, adjust limits).

---

## 10. Security Audit

| Area | Finding | Status |
|------|---------|--------|
| Authentication | No login, session, JWT, or tokens. Role stored in `localStorage`. | Not implemented |
| Authorization / RBAC | All endpoints callable by anyone. `POST /api/reset` wipes DB. | Not implemented |
| Farmer data isolation | `GET /api/state` returns all data. Farmer `<select>` is public. | Not implemented |
| Input validation | Pydantic type checking only. No bounds on rate, weight, crates, advance. | Partially implemented |
| SQL injection | Parameterized queries (`?`) used throughout `ledger.py`. | Fully implemented |
| XSS | `esc()` in `ui.js` escapes `& < > "`. Missing `'` escape. | Fully implemented (minor gap) |
| CSRF | No tokens needed — API is stateless JSON. | N/A (acceptable) |
| Secrets | No hardcoded secrets. `STT_API_KEY` from environment. | Fully implemented |
| Financial integrity | Settled lots editable without re-validation. Negative payouts allowed. | Implemented but defective |

---

## 11. PWA & Offline Audit

- **Service Worker** (`sw.js`): Cache-first for shell assets (25 URLs cached), network-first for `/api/*`. Falls back to `index.html` on network failure.
- **Manifest** (`manifest.webmanifest`): `standalone` display, SVG icon (data URI), start URL `/#/welcome`.
- **Offline queue**: Typed entries saved to localStorage; voice disabled offline (SpeechRecognition needs network). Syncs FIFO on reconnect with per-item retry and status tracking.
- **Connection detection**: `navigator.onLine` + fetch error detection. Visual pill shows online/offline/syncing.
- **Status:** Fully implemented for the current scope. Genuinely useful — offline mandi workers can type entries and sync later.

---

## 12. Docker & Deployment Audit

### Dockerfile (static analysis)
```dockerfile
FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app app
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```
- ✅ Correct base image, dependency install, app copy, and uvicorn start.
- ❌ Runs as `root` — should add `USER` directive.
- ❌ No `HEALTHCHECK`.
- ❌ No `EXPOSE 8000`.
- ❌ No `.dockerignore` file — will copy `.git/`, `tests/`, `data/`, `__pycache__/`.

### docker-compose.yml (static analysis)
```yaml
services:
  mandiledger:
    build: .
    ports:
      - "8000:8000"
    volumes:
      - mandi_data:/data
volumes:
  mandi_data:
```
- ✅ Volume `mandi_data:/data` aligns with `ledger._db_path()` → `/data/mandi.db`.
- ❌ No `environment:` section for `MANDI_DB_PATH`, `SECRET_KEY`, etc.
- ❌ No `restart: unless-stopped`.
- ❌ No `healthcheck:`.

### Runtime Status: **UNVERIFIED.** `docker compose` command was not available in the sandbox environment. Must be tested on host machine.

---

## 13. Test Suite Audit

### Python Tests (tests/test_ledger.py — 16 tests, ALL PASS)

| Test Class | Test | What It Verifies |
|------------|------|-------------------|
| EngineTests | test_example_settlement | settle(42,340,18,5000) produces exact expected values |
| ParserTests | test_auction_fields | Full auction string parses correctly |
| ParserTests | test_devanagari_digits_and_weight | Devanagari `१४, १८, ३४०` converts correctly |
| ParserTests | test_missing_rate_is_reported | Missing field detection works |
| ParserTests | test_words_to_digits_multilingual_phrases | 12 cases: English, Devanagari, mixed |
| ParserTests | test_norm_converts_spoken_numbers | Spoken words become digits for auction parsing |
| LedgerTests | test_happy_path_settles | Full auction → weight → settlement |
| LedgerTests | test_unmatched_weight_is_queued_not_guessed | Weight for nonexistent lot → unmatched |
| LedgerTests | test_duplicate_farmer_needs_review | Ambiguous "Ramesh" → farmer_ambiguous |
| LedgerTests | test_credit_limit_blocks_until_approved | Patil Fruits near limit → needs_review → approve |
| LedgerTests | test_low_confidence_asks_to_repeat | confidence=0.5 → repeat |
| LedgerTests | test_command_rate_change_recalculates_settled_lot | Rate 42→45: farmer_net 8333.2→9292.0 |
| LedgerTests | test_command_cancel_reverses_buyer_outstanding | Cancel reverses outstanding to 0 |
| LedgerTests | test_command_undo_reverts_last_change | Undo reverts rate change |
| LedgerTests | test_sqlite_persists_across_reload_and_exports_csv | DB survives process restart |
| SpeechTests | test_missing_stt_key_uses_browser_fallback | No key → fallback message |

### Node.js Tests (tests/test_queue.mjs — 3 tests, ALL PASS)

| Test | What It Verifies |
|------|-------------------|
| FIFO order | enqueue + order preserves insertion order |
| retry status | retry sets failed/queued and error message |
| persistence | saveQueue + loadQueue round-trips via storage |

### Coverage Gaps
- No FastAPI `TestClient` (HTTP-level) tests.
- No auth/RBAC tests.
- No input validation boundary tests.
- No credit-limit bypass regression test.
- No negative payout test.
- No concurrent access tests.
- No Docker tests.
- No frontend E2E tests.

---

## 14. Documentation Audit

### README.md Accuracy

| Claim | Actual Status |
|-------|---------------|
| "Data is in memory and resets on restart" | **FALSE** — SQLite persistence implemented and tested |
| "Spoken number words are not parsed yet" | **FALSE** — `words_to_digits()` is comprehensive and tested |
| "No auth" | TRUE |
| "No real WhatsApp sending" | TRUE — uses `wa.me` deep link |
| `docker compose up --build` | UNVERIFIED |
| `python3 -m unittest discover -s tests` | TRUE — 16/16 pass |
| `node --test tests/test_queue.mjs` | TRUE — 3/3 pass |

**README.md is partially outdated** and undersells the existing implementation.

---

## 15. WisprFlow Hackathon Relevance Assessment

### What is Wispr Flow?
An OS-level AI dictation tool. Press a hotkey, speak naturally, and it types cleaned/formatted text wherever your cursor is (Gmail, Slack, code editors, etc.). It is NOT a speech recognition API or SDK that integrates into apps.

### Hackathon: "India Runs on Voice" (Scaler × Wispr Flow)
- **Track 4 (Small Businesses):** Voice-driven bookkeeping, inventory management, business automation.
- **MandiLedger fits Track 4 perfectly** — voice-driven agricultural trade accounting for small business operators (commission agents).

### Judging Criteria (from web research)
1. **Wispr Flow Usage & Voice Integration (20%):** How you used Wispr Flow to BUILD the project (dictating code, prompts, documentation).
2. **Prototype Quality & UX (20%):** Functional, polished, stable working prototype.
3. **AI Integration (20%):** How AI is leveraged in the solution.
4. **Problem Understanding & Relevance (15%):** Real-world pain point, localized solution.
5. **LinkedIn Content & Engagement (15%):** Public building documentation.
6. **Innovation & Creativity (10%):** Unique voice-first approach.

### Key Findings
- **Wispr Flow is NOT integrated into MandiLedger's codebase** — and it shouldn't be. Wispr Flow is a development tool, not an API. The app uses browser `SpeechRecognition`, which is the correct approach for end-user voice input.
- **MandiLedger's voice-first architecture is independently compelling** — push-to-talk mandi auction recording, multilingual parsing (Marathi/Hindi/English), spoken-number conversion, and voice read-back.
- **For the hackathon:** Document Wispr Flow usage in development (dictating code, documentation, prompts). The app itself demonstrates voice-first UX for Indian small businesses.
- **AI Integration gap:** Current parser is entirely rule-based. Consider adding AI-powered NLU for free-form voice input (Gemini API or similar) as enhancement.
- **Demo strength:** The auction→weight→settlement→patti flow is a compelling 2-minute demo with voice.

### What Cannot Be Confirmed
- Specific round/phase requirements for this particular hackathon instance.
- Whether Wispr Flow provides any SDK or API for in-app integration (web research indicates it does not).
- Exact submission format requirements beyond "demo video + repo + social proof".
