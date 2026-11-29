# MandiLedger — Complete Project Audit & Implementation Roadmap

**Audit Date:** 2026-11-29  
**Auditor:** Principal Software Architect / Senior Full-Stack, DevOps, QA & Product Engineer  
**Scope:** Full read-only codebase discovery, architecture & security audit, test execution, Docker/deployment assessment, and dependency-aware implementation roadmap.

---

## 1. Executive Summary

MandiLedger is a **functional, SQLite-backed, mobile-first PWA prototype** for voice-assisted mandi (agricultural market yard) operations. Its core loop—recording an auction bid, recording a weight/crate count, matching by lot ID, flagging ambiguities or credit-limit breaches for review, and computing deterministic settlements—is **implemented and working**, backed by 19 passing automated tests (16 Python `unittest`, 3 Node.js queue tests).

However, **significant gaps prevent production deployment**:
1. **Zero Authentication & Data Isolation:** There is no login, session, or role-based access control. Any user can switch roles in Settings, reset the entire database (`POST /api/reset`), or view any farmer's payouts via a public dropdown (`#farmer-sel`) in [farmer.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/farmer.js).
2. **Incomplete Business & Farmer Operations:** Farmers lack a separate authenticated experience, transaction history, dispute reporting, and downloadable receipts. Agents cannot manage farmers, crops, buyers, credit payments, or configurable commission/hamali rates from the UI or database.
3. **Financial Integrity & Concurrency Risks:** A settled lot's rate can be modified via `/api/command` without re-checking buyer credit limits (`app/ledger.py:406-431`). `assign_unmatched` commits deletion of an unmatched weight before `add_weight` pushes an undo snapshot (`app/ledger.py:329-331`). Global mutable caches (`S`, `BUYERS`) are unsafe under multi-worker deployments, and negative `farmer_net` payouts are not prevented.
4. **Hardcoded Domain Data & Stale Docs:** Only 3 farmers (`FARMERS`), 2 default buyers (`DEFAULT_BUYERS`), 3 crops (`CROPS`), and 2 hardcoded settlement rates (`SETTINGS`) exist. `README.md` is outdated—claiming in-memory storage and no spoken-number parsing, whereas SQLite persistence and multilingual `words_to_digits` are actually implemented.
5. **Deployment & Docker Readiness:** `Dockerfile` and `docker-compose.yml` exist and align on `/data/mandi.db`, but lack a `/health` endpoint, `HEALTHCHECK`, non-root user, `.dockerignore`, restart policies, and environment configuration. Runtime Docker execution (`docker compose up --build`) is **UNVERIFIED** in this audit because Docker CLI access was blocked by the sandboxed audit environment.

---

## 2. Existing Project Architecture

MandiLedger uses a **monolithic FastAPI backend** serving a **vanilla ES-module Single Page Application (SPA)** with a Service Worker (`sw.js`) for offline app-shell caching.

```
┌───────────────────────────────────────────────────────────────────────┐
│ Browser / Mobile PWA (app/static/)                                    │
│  ├── index.html + styles.css (mobile-first glassmorphic UI, 440px)    │
│  ├── sw.js + manifest.webmanifest (cache-first shell)                 │
│  ├── js/voice.js (Web Speech API SpeechRecognition + speechSynthesis) │
│  ├── js/queue.js (localStorage offline queue: ml_offline_queue_v1)    │
│  └── js/router.js + js/screens/*.js (12 hash-routed screens)          │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ HTTP / JSON (REST, no auth)
┌───────────────────────────────▼───────────────────────────────────────┐
│ FastAPI Backend (app/main.py)                                         │
│  ├── GET  /api/state          (full DB dump: lots, buyers, audit)     │
│  ├── GET  /api/speech/status  (STT_API_KEY check)                     │
│  ├── GET  /api/export.csv     (settled lots CSV)                      │
│  ├── POST /api/auction        -> ledger.add_auction()                 │
│  ├── POST /api/weight         -> ledger.add_weight()                  │
│  ├── POST /api/command        -> ledger.command() (undo/cancel/rate)  │
│  ├── POST /api/confirm        -> ledger.confirm()                     │
│  ├── POST /api/assign         -> ledger.assign_unmatched()            │
│  └── POST /api/reset          -> ledger.reset()                       │
├───────────────────────────────────────────────────────────────────────┤
│ Domain & Parsing Services                                             │
│  ├── app/parser.py  (multilingual words_to_digits, regex extraction)  │
│  ├── app/engine.py  (Decimal deterministic settlement math)           │
│  ├── app/speech.py  (STTProvider protocol + BrowserFallback stub)     │
│  └── app/ledger.py  (SQLite persistence + global S/BUYERS cache)      │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ sqlite3
┌───────────────────────────────▼───────────────────────────────────────┐
│ SQLite Database (/data/mandi.db or ./data/mandi.db or MANDI_DB_PATH)  │
│  Tables: lots, buyers, unmatched, audit, undo_stack                   │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 3. Complete Directory Structure

```text
MandiLedger/
├── .gitignore
├── Dockerfile
├── README.md
├── docker-compose.yml
├── requirements.txt
├── app/
│   ├── __init__.py
│   ├── engine.py
│   ├── ledger.py
│   ├── main.py
│   ├── parser.py
│   ├── speech.py
│   └── static/
│       ├── index.html
│       ├── manifest.webmanifest
│       ├── styles.css
│       ├── sw.js
│       └── js/
│           ├── api.js
│           ├── app.js
│           ├── queue.js
│           ├── router.js
│           ├── ui.js
│           ├── voice.js
│           └── screens/
│               ├── auction.js
│               ├── farmer.js
│               ├── home.js
│               ├── language.js
│               ├── ledger.js
│               ├── lot.js
│               ├── review.js
│               ├── role.js
│               ├── settings.js
│               ├── weigh.js
│               ├── weigh_history.js
│               └── welcome.js
└── tests/
    ├── __init__.py
    ├── test_ledger.py
    └── test_queue.mjs
```

---

## 4. Existing Feature Inventory

### Backend Endpoints (`app/main.py`)
| Method | Path | Request Body | Response / Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/state` | — | Returns all `lots` (with `slips` attached if settled), `unmatched`, `buyers`, `audit`, `stt`. |
| `GET` | `/api/speech/status` | — | Returns `{"configured": bool, "message": str}`. |
| `GET` | `/api/export.csv` | — | Downloads CSV of all `settled` lots. |
| `POST` | `/api/auction` | `{"text": str, "confidence": float}` | Parses and creates lot, checks confidence/duplicates/farmer ambiguity/unknown buyer. |
| `POST` | `/api/weight` | `{"text": str, "confidence": float}` | Parses weight/crates, matches open lot or queues in `unmatched`, settles if clear. |
| `POST` | `/api/command` | `{"text": str, "confidence": float}` | Executes `undo`, `cancel lot <id>`, or `lot <id> rate <val>`. |
| `POST` | `/api/confirm` | `{"lot": str, "farmer": str\|null, "approve": bool}` | Resolves `farmer_ambiguous`, `unknown_buyer`, or `credit_limit` and triggers settlement. |
| `POST` | `/api/assign` | `{"index": int, "lot": str}` | Assigns an unmatched weight entry by array index to an open lot. |
| `POST` | `/api/reset` | — | Wipes all SQLite tables and re-seeds `DEFAULT_BUYERS`. |

### Frontend Routes (`app/static/js/app.js`)
- `#/welcome`, `#/language`, `#/role`, `#/home`, `#/auction`, `#/review`, `#/ledger`, `#/weigh`, `#/weigh-history`, `#/farmer`, `#/lot/:id`, `#/settings`.

---

## 5. Feature Implementation Status Matrix

Status Legend: **COMPLETE** | **PARTIALLY IMPLEMENTED** | **NOT IMPLEMENTED** | **IMPLEMENTED BUT NEEDS REFACTORING** | **BROKEN**

### A. Core Application
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Application initialization | IMPLEMENTED BUT NEEDS REFACTORING | `ledger.init_db()` runs at module import time in `app/main.py:8`; no lifespan handler. |
| Configuration management | PARTIALLY IMPLEMENTED | Only `MANDI_DB_PATH` and `STT_API_KEY` read via `os.environ.get`; no central config/settings module. |
| API architecture | IMPLEMENTED BUT NEEDS REFACTORING | Flat REST routes in `main.py`; domain errors return HTTP 200 `{status: "repeat"}`; `/api/state` dumps entire DB. |
| Error handling | PARTIALLY IMPLEMENTED | No global exception handlers or structured error responses; frontend silently swallows several API errors. |
| Logging | NOT IMPLEMENTED | No Python `logging` configuration; relies on default Uvicorn stdout logs. |
| Dependency management | PARTIALLY IMPLEMENTED | `requirements.txt` pins `fastapi==0.115.0` and `uvicorn==0.30.6`; no dev/test dependencies file. |

### B. Voice Intelligence
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Push-to-talk recording | COMPLETE | `attachHoldToTalk` in `voice.js` uses pointer events (`pointerdown`/`up`/`leave`/`cancel`). |
| Marathi speech recognition | PARTIALLY IMPLEMENTED | Uses browser `SpeechRecognition` (`mr-IN`); no server-side STT HTTP client (`ConfiguredSTTProvider` raises `NotImplementedError`). |
| Hindi speech recognition | PARTIALLY IMPLEMENTED | Same as Marathi (`hi-IN` via browser Web Speech API). |
| English & mixed-language input | PARTIALLY IMPLEMENTED | `en-IN` supported; `parser.py` handles mixed English/Devanagari tokens. |
| Spoken number conversion | COMPLETE | `words_to_digits` in `parser.py` converts English, Romanized Hindi/Marathi, and Devanagari 0–99, hundreds, thousands, lakhs. |
| Farmer & buyer name recognition | PARTIALLY IMPLEMENTED | Substring/first-name match against 3 hardcoded English `FARMERS` and DB `buyers`; fails on Devanagari/transliterated names. |
| Crop dictionary | PARTIALLY IMPLEMENTED | Hardcoded 3 crops (`Tomato`, `Onion`, `Potato`) in `parser.py:11-13`. |
| Lot information extraction | COMPLETE | Regex extraction for lot, rate, crop, buyer, advance, farmer. |
| Weight extraction | COMPLETE | Regex extraction for crates and kg weight (`parse_weight`). |
| Confidence handling | COMPLETE | Rejects `< 0.80` (`MIN_CONFIDENCE`) and asks user to repeat. |
| Spoken confirmation & read-back | PARTIALLY IMPLEMENTED | `speak(r.say)` via `speechSynthesis` + read-back card on Auction/Weigh; Farmer read-back ignores voice query content. |
| Typed fallback | COMPLETE | Text input + Enter submit + sample chips on Auction and Weigh screens. |
| Demo mode | COMPLETE | Sample phrase chips + `Reset demo` button in Settings. |
| Offline recording queue | COMPLETE | `queue.js` persists typed entries in `localStorage` (`ml_offline_queue_v1`) and syncs FIFO on reconnect. |

### C. Auction Management
| Feature | Status | Notes |
| :--- | :--- | :--- |
| New auction creation | COMPLETE | `POST /api/auction` -> `ledger.add_auction`. |
| Unique lot identification | COMPLETE | Duplicate lot ID rejected with `"Lot X already exists."` |
| Farmer identification | PARTIALLY IMPLEMENTED | Matches only 3 hardcoded `FARMERS`; flags `farmer_ambiguous` if >1 match. |
| Crop selection | PARTIALLY IMPLEMENTED | Voice/text only, limited to 3 crops; no UI dropdown/dictionary management. |
| Rate recording | COMPLETE | Parsed from speech/text; editable via `command("lot X rate Y")`. |
| Buyer selection | PARTIALLY IMPLEMENTED | Matches DB `buyers`; flags `unknown_buyer` if not in DB. |
| Advance recording | PARTIALLY IMPLEMENTED | Parsed from speech/text; defaults to `0.0`; not editable after creation except via `undo`. |
| Lot editing | PARTIALLY IMPLEMENTED | Only rate can be updated (`lot.js` / `command`); cannot edit farmer, crop, buyer, or advance. |
| Lot cancellation | COMPLETE | `command("cancel lot X")` reverses buyer outstanding and marks cancelled. |
| Duplicate detection | PARTIALLY IMPLEMENTED | Prevents duplicate `lot` ID; does not detect duplicate farmer+crop+rate submissions. |

### D. Weighing Management
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Open lots listing | COMPLETE | Shown on `weigh.js` and `review.js`. |
| Weight & crate recording | COMPLETE | `POST /api/weight` -> `ledger.add_weight`. |
| Auction-to-weight matching | COMPLETE | Matches by `lot` ID. |
| Unmatched weights queue | IMPLEMENTED BUT NEEDS REFACTORING | Queued in `unmatched` table; `assign_unmatched` has an undo-order bug (`ledger.py:329-331`). |
| Weight correction | NOT IMPLEMENTED | No command or UI to edit weight/crates once recorded (only `undo` or `cancel`). |
| Duplicate weight prevention | PARTIALLY IMPLEMENTED | If `lot["weight"]` already exists, second weight is routed to `unmatched` rather than explicitly rejected as duplicate. |

### E. Accounting Engine
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Gross calculation | COMPLETE | `Decimal` `rate * weight` rounded `ROUND_HALF_UP` to 2 decimals. |
| Commission calculation | PARTIALLY IMPLEMENTED | Deterministic `6%`, but hardcoded in `app/engine.py:5`. |
| Hamali calculation | PARTIALLY IMPLEMENTED | Deterministic `Rs 5/crate`, but hardcoded in `app/engine.py:5`. |
| Crate charges | PARTIALLY IMPLEMENTED | Combined into `hamali_per_crate`; no separate crate rental/deposit field. |
| Advance deductions | PARTIALLY IMPLEMENTED | Deducted from gross; **BUG:** allows negative `farmer_net` if advance exceeds net proceeds. |
| Farmer net payout | COMPLETE | `gross - commission - hamali - advance`. |
| Buyer billing | COMPLETE | `buyer_bill = gross` (no buyer-side mandi cess/commission if applicable). |
| Credit-limit validation | BROKEN (bypassable) | Checked on initial settlement, **bypassed** when rate is increased on a settled lot via `/api/command` (`ledger.py:406-431`). |
| Settlement finalization | PARTIALLY IMPLEMENTED | Auto-settles immediately; no explicit lock/finalized state preventing silent mutation. |
| Reversal and recalculation | IMPLEMENTED BUT NEEDS REFACTORING | `undo` and `rate_change` recalculate and update `buyer.outstanding`, but `undo` overwrites current state snapshots rather than posting immutable reversal entries. |
| Audit trail | PARTIALLY IMPLEMENTED | Logs actions to `audit` table, but lacks actor/user identity, old/new JSON diffs, and immutability enforcement. |

### F. Farmer Functionality
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Farmer registration / identification | NOT IMPLEMENTED | Hardcoded 3-item `FARMERS` list in `ledger.py` and `DEFAULT_FARMERS` in `farmer.js`. |
| Secure farmer authentication | NOT IMPLEMENTED | Public `<select id="farmer-sel">` dropdown; anyone can view any farmer's records. |
| Personal dashboard | PARTIALLY IMPLEMENTED | `farmer.js` shows total payout, settled/waiting counts, and lot list, but scoped by dropdown, not auth. |
| Total payout summary | COMPLETE | Calculated on client in `farmer.js` from settled lots. |
| Settled and pending lots | COMPLETE | Filtered in `farmer.js`. |
| Individual lot details | PARTIALLY IMPLEMENTED | Links to shared `#/lot/:id`, which exposes **agent controls** (rate edit & cancel lot button!) to farmers. |
| Itemized patti & deductions | COMPLETE | Shown in `lot.js` and inline `<pre class="slip">` in `farmer.js`. |
| Payment status | NOT IMPLEMENTED | No paid/unpaid/partial settlement payout tracking. |
| Transaction history | NOT IMPLEMENTED | No dedicated farmer transaction/payout history screen. |
| Downloadable receipts | NOT IMPLEMENTED | Text `<pre>` only; no PDF or printable receipt view. |
| WhatsApp sharing | PARTIALLY IMPLEMENTED | `https://wa.me/?text=...` deep link works; no server-side WhatsApp API. |
| Marathi/Hindi voice inquiry | BROKEN / PLACEHOLDER | `#ask-hisaab` triggers `showAndSpeak()` regardless of spoken words and speaks English text. |
| Dispute reporting | NOT IMPLEMENTED | No dispute model, API, or UI screen. |
| Advance request functionality | NOT IMPLEMENTED | Not present. |

### G. Business Operations
| Feature | Status | Notes |
| :--- | :--- | :--- |
| Agent dashboard | COMPLETE | `home.js` shows KPIs, quick actions, queue, and recent lots. |
| Munshi workflow | PARTIALLY IMPLEMENTED | Shares `agent` role; no separate munshi permissions or multi-user attribution. |
| Weighman workflow | COMPLETE | Dedicated `weigh` and `weigh-history` screens. |
| Buyer management | NOT IMPLEMENTED | No UI/API to add/edit buyers, adjust credit limits, or record buyer payments. |
| Farmer management | NOT IMPLEMENTED | No UI/API to add/edit farmers. |
| Credit management | PARTIALLY IMPLEMENTED | `ledger.js` displays buyer outstanding vs limit progress bars; no payment collection to reduce outstanding. |
| Daily transaction reports | PARTIALLY IMPLEMENTED | `ledger.js` lists settled lots; no date filter or daily summary totals. |
| CSV export | COMPLETE | `GET /api/export.csv` exports settled lots. |
| Printable documents | NOT IMPLEMENTED | No `@media print` CSS or print-formatted patti/bill view. |
| Settings & rate configuration | PARTIALLY IMPLEMENTED | `settings.js` only has language, role switch, STT status, and demo reset; no rate/shop settings. |

### H. UI/UX (18 Required Screens)
| Required Screen | Status | Existing Route / Gap |
| :--- | :--- | :--- |
| 1. Welcome | COMPLETE | `#/welcome` (`welcome.js`) |
| 2. Language selection | COMPLETE | `#/language` (`language.js`) |
| 3. Role selection | COMPLETE | `#/role` (`role.js`) |
| 4. Agent dashboard | COMPLETE | `#/home` (`home.js`) |
| 5. Auction recording | COMPLETE | `#/auction` (`auction.js`) |
| 6. Weighing | COMPLETE | `#/weigh` (`weigh.js`) |
| 7. Review and exceptions | COMPLETE | `#/review` (`review.js`) |
| 8. Ledger | PARTIALLY IMPLEMENTED | `#/ledger` (`ledger.js`) — lacks date filtering & payment tracking |
| 9. Buyer management | NOT IMPLEMENTED | Missing screen & API |
| 10. Farmer management | NOT IMPLEMENTED | Missing screen & API |
| 11. Lot details | IMPLEMENTED BUT NEEDS REFACTORING | `#/lot/:id` (`lot.js`) — exposes edit/cancel to farmers |
| 12. Patti and bill | PARTIALLY IMPLEMENTED | Embedded in `lot.js`; no dedicated printable/downloadable view |
| 13. Farmer dashboard | IMPLEMENTED BUT NEEDS REFACTORING | `#/farmer` (`farmer.js`) — uses insecure dropdown |
| 14. Farmer lot details | NOT IMPLEMENTED | Reuses agent `lot.js` |
| 15. Farmer transaction history | NOT IMPLEMENTED | Missing |
| 16. Dispute reporting | NOT IMPLEMENTED | Missing |
| 17. Settings | PARTIALLY IMPLEMENTED | `#/settings` (`settings.js`) — missing configurable rates |
| 18. Authentication | NOT IMPLEMENTED | Missing |

---

## 6. Frontend Audit

- **Architecture:** Clean, zero-dependency ES modules (`app.js`, `router.js`, `api.js`, `ui.js`, `voice.js`, `queue.js`, and 12 screen modules). Hash-based routing (`#/route`) works well with `sw.js` offline fallback.
- **Responsive & Visual Design:** Mobile-first 440px centered `.shell` with glassmorphism, dark mode (`prefers-color-scheme: dark`), `48px+` touch targets, `focus-visible` outlines, `prefers-reduced-motion` support, and `aria-live="polite"` status banners.
- **Bugs & Weaknesses:**
  - `lot.js` renders `#lot-cmd-say` (line 85) but never populates it, and doesn't catch `api.command` errors or handle `status === "repeat"`.
  - `farmer.js` uses `selected = names[0]` on every render, losing state on navigation, and has no auth.
  - `sw.js` uses cache-first for all non-`/api/` assets (`mandiledger-v2`), risking stale JS/CSS in production without automated cache-busting.
  - `styles.css` caps `.shell` at `max-width: 440px`, which leaves wide desktop/tablet screens mostly empty, and lacks `@media print` rules for pattis/bills.

---

## 7. Backend Audit

- **Architecture:** `app/main.py` (92 lines) defines Pydantic models and routes; `app/ledger.py` (483 lines) mixes SQLite data access, in-memory caching, business rules, voice command parsing, and slip formatting.
- **Weaknesses:**
  - **Monolithic `ledger.py`:** Needs separation into `db.py`, `repositories/`, `services/auction.py`, `services/settlement.py`, `services/auth.py`.
  - **Concurrency:** `sqlite3.connect(_db_path())` without `timeout` or `WAL` mode, combined with global `S` and `BUYERS` dicts, will cause race conditions or `database is locked` errors under concurrent requests or multiple workers.
  - **No `/health` endpoint** for container orchestration.
  - **Unbounded `/api/state`:** Returns every lot and audit entry ever created in one JSON response.

---

## 8. Database Audit

- **Engine:** SQLite (`_db_path()` checks `MANDI_DB_PATH`, then `/data/mandi.db`, then `./data/mandi.db`).
- **Schema (`app/ledger.py:60-88`):**
  - `lots (lot TEXT PRIMARY KEY, data TEXT NOT NULL)` — JSON blob! Cannot query/index by `farmer`, `buyer`, `status`, or `created_at` in SQL.
  - `buyers (name TEXT PRIMARY KEY, limit_amt REAL, outstanding REAL)` — uses `REAL` (floating point) instead of integer paise or `NUMERIC`/`DECIMAL` text.
  - `unmatched (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL)` — JSON blob.
  - `audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, action TEXT, lot TEXT, detail TEXT)`.
  - `undo_stack (id INTEGER PRIMARY KEY AUTOINCREMENT, detail TEXT, snapshot TEXT)` — stores full DB JSON snapshots on every mutation, which will grow quadratically ($O(N^2)$ storage).
- **Missing Tables:** `users`, `farmers`, `crops`, `settings`, `payments`, `disputes`, `settlement_revisions`.
- **Migrations:** None (uses `CREATE TABLE IF NOT EXISTS`).

---

## 9. Voice Processing Audit

- **Strengths:**
  - Zero-key browser `SpeechRecognition` with `speechSynthesis` read-back and typed fallback.
  - `app/parser.py` has a well-tested `words_to_digits()` covering English, Romanized Hindi/Marathi, and Devanagari 0–99 + compound hundreds + scales (`सौ`, `शंभर`, `हजार`, `लाख`).
  - Rejects `confidence < 0.80` instead of guessing.
- **Weaknesses:**
  - `ConfiguredSTTProvider` in `app/speech.py:25-26` raises `NotImplementedError`; no `/api/speech/transcribe` audio upload endpoint exists.
  - `FARMERS` and `CROPS` are English-keyed/hardcoded; Devanagari farmer names (e.g. `रमेश बारामती`) and additional crops (e.g. `सोयाबीन`, `गहू`, `डाळिंब`) are not recognized.
  - `farmer.js` voice button `#ask-hisaab` is a stub that ignores the transcript.

---

## 10. Accounting Correctness Audit

- **Strengths:** `app/engine.py` uses `decimal.Decimal` with `ROUND_HALF_UP` to 2 decimal places (`q()`).
- **Critical Defects:**
  1. **Hardcoded Rates:** `SETTINGS = {"commission_pct": D("6"), "hamali_per_crate": D("5")}` cannot be configured per market or shop.
  2. **Credit-Limit Bypass:** `command("lot X rate Y")` on a settled lot (`ledger.py:406-431`) recalculates `settlement` and updates `buyer.outstanding` **without** checking `_credit_issue()`.
  3. **Negative Payouts Allowed:** If `advance > gross - commission - hamali`, `farmer_net` becomes negative without validation or warning.
  4. **Float vs Decimal Drift:** `buyers.outstanding` is stored as SQLite `REAL` and mutated with Python `float` (`+=`), risking floating-point drift over many transactions.
  5. **Silent Overwrite via `undo`:** `undo` deletes and replaces rows in `lots`/`buyers` rather than creating immutable reversal ledger entries.

---

## 11. Farmer Functionality Audit

- **Current State:** Single screen (`#/farmer` in `farmer.js`) with a public `<select>` listing `DEFAULT_FARMERS` plus any farmer names found in `lots`.
- **Security Failure:** Zero authentication. Any user can select any farmer and view their earnings, lot details, and WhatsApp patti. Navigating to `#/lot/:id` from `#/farmer` exposes the **Update rate** and **Cancel lot** buttons to the farmer.
- **Missing Capabilities:** Farmer login (e.g., phone + PIN/OTP), farmer registration, isolated `/api/farmer/*` endpoints, payment status tracking, transaction history, downloadable receipts, dispute reporting, and actual voice-query parsing.

---

## 12. Security Assessment

| Area | Finding | Severity |
| :--- | :--- | :--- |
| **Authentication** | Completely absent. Role is stored in `localStorage` (`ml_role`). | **CRITICAL** |
| **Authorization / RBAC** | Absent. Any client can call `/api/reset`, `/api/command`, `/api/confirm`, `/api/export.csv`. | **CRITICAL** |
| **Farmer Data Isolation** | Absent. `/api/state` returns all farmers' data to everyone. | **CRITICAL** |
| **Financial Integrity** | Settled lots can be rate-edited without credit check or lock; `POST /api/reset` wipes all financial records with no auth. | **HIGH** |
| **SQL Injection** | Protected (parameterized `?` queries used throughout `ledger.py`). | **PASS** |
| **XSS Protection** | `ui.js` `esc()` escapes `& < > "`; used consistently in templates. | **GOOD** (add `'` escaping) |
| **Input Validation** | `main.py` validates types via Pydantic, but lacks bounds (`rate > 0`, `weight > 0`, `crates > 0`, `advance >= 0`). | **MEDIUM** |
| **Secrets & Env** | No hardcoded secrets; `STT_API_KEY` read from env. Needs `SECRET_KEY` / JWT secret handling when auth is added. | **MEDIUM** |

---

## 13. Docker and Deployment Assessment

- **Static Audit of `Dockerfile`:**
  - Uses `python:3.12-slim`, installs `requirements.txt`, copies `app/`, runs `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
  - **Gaps:** Runs as `root`; no `HEALTHCHECK`; no `.dockerignore`; does not pre-create `/data` with non-root ownership; no `STOPSIGNAL` or proxy header flags.
- **Static Audit of `docker-compose.yml`:**
  - Defines service `mandiledger` on `8000:8000` with named volume `mandi_data:/data` (which aligns with `ledger._db_path()`).
  - **Gaps:** Missing `environment:` (`MANDI_DB_PATH=/data/mandi.db`, `ENV`, `SECRET_KEY`), `restart: unless-stopped`, `healthcheck:`.
- **Runtime Verification:** **UNVERIFIED.** Running `docker --version` inside the audit sandbox returned `Access is denied` on `C:\Users\Dell\.docker\config.json` and `docker compose` was unavailable in the sandboxed shell. `docker compose up --build` must be tested on the host with Docker Desktop running.
- **Realistic Compatibility:** **Yes**, the project is small, pure-Python + static JS, has no paid external dependencies, and already targets `/data/mandi.db`. With a `/health` endpoint, non-root `Dockerfile` user, `.dockerignore`, and `docker-compose.yml` healthcheck/env updates, it will be cleanly Docker-compatible.

---

## 14. Existing Test Results

Executed read-only on 2026-11-29:
1. **Python Unit Tests (`python -m unittest discover -s tests -v`):**
   - **16 tests ran, 16 passed (2.418s)** (`EngineTests`: 1, `ParserTests`: 5, `LedgerTests`: 9, `SpeechTests`: 1).
2. **Node.js Queue Tests (`node --test tests/test_queue.mjs`):**
   - **3 tests ran, 3 passed (113.9ms)**.

**Critical Missing Tests:**
- FastAPI HTTP/API integration tests (`TestClient` for all endpoints, status codes, validation errors).
- Auth, RBAC, and farmer data isolation tests.
- Credit-limit bypass test on `rate_change` of a settled lot.
- Negative `farmer_net` / negative `rate`/`weight` validation tests.
- `assign_unmatched` undo-integrity test.
- Concurrent SQLite access / multi-request persistence tests.
- Frontend E2E / DOM tests and Docker build/health/volume-persistence tests.

---

## 15. Technical Debt and Identified Bugs

### Confirmed Bugs
1. **Credit-limit bypass on settled lot rate change** (`app/ledger.py:406-431`).
2. **`assign_unmatched` breaks `undo` atomicity** (`app/ledger.py:329-331` commits `DELETE FROM unmatched` before `add_weight` pushes undo).
3. **Negative `farmer_net` allowed** when `advance` exceeds net proceeds (`app/engine.py:17`).
4. **Farmer voice inquiry stub** ignores spoken input (`app/static/js/screens/farmer.js:92-93`).
5. **Unused error banner & silent failures** in `lot.js` (`#lot-cmd-say` never populated).
6. **Outdated `README.md`** contradicts actual SQLite and `words_to_digits` implementation.

### Technical Debt
1. Monolithic `app/ledger.py` mixing DB, cache, business logic, and slip formatting.
2. JSON-blob schema (`lots`, `unmatched`) preventing SQL queries/indexing, and $O(N^2)$ `undo_stack` full-DB snapshots.
3. Global mutable dicts (`S`, `BUYERS`) unsafe for concurrency/multi-worker Uvicorn.
4. Hardcoded `FARMERS`, `CROPS`, `SETTINGS`.
5. No database migration framework (e.g., Alembic or versioned SQL migrations).

---

## 16. Recommended Target Architecture

Keep the lightweight, zero-mandatory-key stack (**HTML5/CSS3/ES-Modules + FastAPI + SQLite/PostgreSQL-ready**), refactoring structure without unnecessary framework rewrites:
- **Backend (`app/`):**
  - `app/config.py`: Environment-driven settings (`MANDI_DB_PATH`, `DATABASE_URL`, `SECRET_KEY`, `STT_API_KEY`, `ENV`).
  - `app/db/`: Relational SQLite schema (normalized tables: `users`, `farmers`, `buyers`, `crops`, `settings`, `lots`, `settlements`, `ledger_entries`, `unmatched_weights`, `disputes`, `audit_log`) with SQLite `WAL` mode + `busy_timeout`, and versioned SQL migrations (and optional PostgreSQL support via `DATABASE_URL` in production).
  - `app/services/`: `auth_service.py` (JWT/cookie session + PBKDF2/bcrypt PIN/password), `auction_service.py`, `weighing_service.py`, `settlement_service.py` (immutable ledger + reversal entries), `parser.py`, `speech.py`.
  - `app/routers/`: `health.py`, `auth.py`, `auction.py`, `weighing.py`, `ledger.py`, `buyers.py`, `farmers.py`, `settings.py`, `disputes.py`.
- **Frontend (`app/static/`):**
  - Preserve existing mobile-first glassmorphic UI and offline queue (`queue.js`).
  - Add responsive tablet/desktop container breakpoints (`@media (min-width: 768px)`) and `@media print` patti/bill styles.
  - Add missing screens (`login`, `buyers`, `farmers`, `patti`, `farmer-lot`, `farmer-history`, `disputes`) and role-guard routes in `router.js`.

---

## 17. Dependency-Aware Implementation Packages

### Package 1 (P1): Critical Bug Fixes, Config, Logging & Health Check
- **Status:** PARTIALLY IMPLEMENTED | **Depends on:** None
- **Problems:** Credit-limit bypass on `rate_change`, `assign_unmatched` undo bug, negative `farmer_net`, no `/health`, no central config/logging, `lot.js` silent errors.
- **Files:** `app/config.py` (new), `app/main.py`, `app/engine.py`, `app/ledger.py`, `app/static/js/screens/lot.js`, `tests/test_ledger.py`.
- **Implementation:** Add `config.py` and Python `logging`; add `GET /health`; fix credit-limit check in `rate_change`; fix `assign_unmatched` transaction/undo; validate `rate > 0, weight > 0, crates > 0, advance >= 0` and guard `farmer_net >= 0`; wire `#lot-cmd-say` in `lot.js`.
- **Acceptance Criteria:** All 16+ existing tests pass plus new regression tests for credit-limit bypass, negative payout rejection, and `/health` returning `200 OK`.

### Package 2 (P2): Relational Database Schema, Migrations & Concurrency Safety
- **Status:** IMPLEMENTED BUT NEEDS REFACTORING | **Depends on:** P1
- **Problems:** JSON-blob tables, global `S`/`BUYERS` caches, $O(N^2)$ `undo_stack`, no migrations, float currency math.
- **Files:** `app/db.py` (new), `app/migrations/` (new), `app/ledger.py` (refactored into services/repos).
- **Implementation:** Enable SQLite `WAL` + `FOREIGN KEYS`; normalize tables (`lots`, `buyers`, `farmers`, `crops`, `settings`, `settlements`, `audit_log`, `unmatched_weights`, `users`, `disputes`); store money as integer paise or `TEXT` Decimal; remove global `S`/`BUYERS` caches; add startup migration runner.
- **Acceptance Criteria:** DB survives container/process restart; concurrent requests do not lock or corrupt state; existing data flow works end-to-end.

### Package 3 (P3): Authentication, RBAC & Farmer Data Isolation
- **Status:** NOT IMPLEMENTED | **Depends on:** P2
- **Problems:** No login, public `/api/reset`, public `/api/state`, public farmer dropdown.
- **Files:** `app/services/auth.py` (new), `app/routers/auth.py` (new), `app/main.py`, `app/static/js/screens/login.js` (new), `app/static/js/router.js`, `app/static/js/api.js`.
- **Implementation:** Token/cookie auth (JWT or signed session cookie) with phone/username + PIN/password; roles: `admin`/`agent`, `munshi`, `weighman`, `farmer`; protect `/api/reset` (admin/demo-mode only); scope `/api/farmer/*` to authenticated `farmer_id`; add `#/login` screen and route guards.
- **Acceptance Criteria:** Unauthenticated API calls return `401`; farmer A cannot access farmer B's lots/pattis (`403`); weighman cannot edit rates or reset DB.

### Package 4 (P4): Configurable Accounting Engine & Immutable Ledger Reversals
- **Status:** PARTIALLY IMPLEMENTED | **Depends on:** P2, P3
- **Problems:** Hardcoded `6%` commission and `Rs 5` hamali; `undo` mutates settled rows silently; no buyer payment recording.
- **Files:** `app/engine.py`, `app/services/settlement.py` (new), `app/routers/settings.py` (new), `app/static/js/screens/settings.js`.
- **Implementation:** Load `commission_pct`, `hamali_per_crate`, `mandi_cess_pct` from `settings` table; lock finalized settlements and record rate changes/cancellations as immutable reversal + replacement entries in `settlement_revisions` + `audit_log` with `actor_id`; add buyer payment recording (`POST /api/buyers/{id}/payments`).
- **Acceptance Criteria:** Changing rates in Settings applies to new settlements without altering historical settled lots; reversals produce balanced audit entries.

### Package 5 (P5): Business Operations — Farmers, Buyers, Crops & Reports
- **Status:** NOT IMPLEMENTED | **Depends on:** P3, P4
- **Problems:** Hardcoded 3 farmers, 2 buyers, 3 crops; no management UIs; no daily report filters.
- **Files:** `app/routers/farmers.py`, `app/routers/buyers.py`, `app/routers/crops.py`, `app/parser.py`, `app/static/js/screens/farmers.js`, `buyers.js`, `ledger.js`.
- **Implementation:** CRUD APIs and screens for Farmers, Buyers (with credit limits & payments), and Crops (with Marathi/Hindi/English aliases fed dynamically to `parser.py`); date-filtered daily reports and CSV export.
- **Acceptance Criteria:** Newly added farmer/crop/buyer is immediately recognized by voice/text parser.

### Package 6 (P6): Complete Farmer Experience & Dispute Workflow
- **Status:** PARTIALLY IMPLEMENTED | **Depends on:** P3, P4, P5
- **Problems:** Shared `lot.js` exposes agent buttons; no transaction history, printable patti, or dispute reporting; broken voice inquiry.
- **Files:** `app/routers/disputes.py`, `app/static/js/screens/farmer.js`, `farmer_lot.js`, `farmer_history.js`, `disputes.js`, `patti.js`, `styles.css`.
- **Implementation:** Farmer-only dashboard, `#/farmer/lot/:id`, `#/farmer/history`, `#/disputes` (create/track disputes), printable `@media print` Patti & Bill view, and working Marathi/Hindi voice inquiry parser (`"माझा हिशोब"`, `"लॉट १४"`).
- **Acceptance Criteria:** Farmer can log in, view only own lots, hear localized summary, print/download patti, and file a dispute.

### Package 7 (P7): Voice & Offline Resilience Enhancements
- **Status:** PARTIALLY IMPLEMENTED | **Depends on:** P5
- **Problems:** `ConfiguredSTTProvider` is a stub; `sw.js` cache-first can serve stale assets; no weight correction command.
- **Files:** `app/speech.py`, `app/parser.py`, `app/static/sw.js`, `app/static/js/voice.js`.
- **Implementation:** Implement `POST /api/speech/transcribe` (optional when `STT_API_KEY` is set, zero-key browser fallback remains default); add weight correction command (`lot 14 weight 350 kilo`); switch `sw.js` to network-first for `/js/*` and `/styles.css`.
- **Acceptance Criteria:** App starts and works with no `STT_API_KEY`; offline queue syncs reliably; weight corrections update settlement and audit log.

### Package 8 (P8): Production Docker, Security Hardening & Final QA
- **Status:** PARTIALLY IMPLEMENTED | **Depends on:** P1–P7
- **Problems:** `Dockerfile` runs as root, lacks `HEALTHCHECK`/`.dockerignore`; `docker-compose.yml` lacks env/healthcheck/restart policy; Docker runtime unverified.
- **Files:** `Dockerfile`, `docker-compose.yml`, `.dockerignore` (new), `README.md`, `tests/test_api.py` (new).
- **Implementation:** Non-root user in `Dockerfile`, `.dockerignore`, `HEALTHCHECK` calling `/health`, `restart: unless-stopped` and env vars in `docker-compose.yml`, full API + RBAC + persistence test suite, and live `docker compose up --build` verification.
- **Acceptance Criteria:** `docker compose up --build` starts healthy, serves UI at `http://localhost:8000`, persists SQLite data across `docker compose down && docker compose up`, and passes all unit, API, and queue tests.

---

## 18. File-by-File Implementation Plan (Summary)

- **New Backend Files:** `app/config.py`, `app/db.py`, `app/migrations/001_init.sql`, `app/services/{auth,auction,weighing,settlement}.py`, `app/routers/{health,auth,farmers,buyers,crops,settings,disputes}.py`, `tests/test_api.py`.
- **Modified Backend Files:** `app/main.py` (register routers, lifespan, error handlers), `app/engine.py` (configurable settings, negative payout guard), `app/parser.py` (dynamic farmer/buyer/crop lists, weight correction command), `app/speech.py` (optional HTTP STT implementation), `app/ledger.py` (decomposed into services).
- **New Frontend Files:** `app/static/js/screens/{login,buyers,farmers,patti,farmer_lot,farmer_history,disputes}.js`.
- **Modified Frontend Files:** `app/static/js/{app,router,api,ui,voice}.js`, `app/static/js/screens/{lot,farmer,ledger,settings}.js`, `app/static/styles.css` (responsive + `@media print`), `app/static/sw.js`.
- **Infra/Docs:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `requirements.txt`, `README.md`.

---

## 19. Testing and Acceptance Criteria

- **Unit Tests (`unittest` / `pytest`):** `engine.py` (Decimal rounding, configurable rates, negative net guard), `parser.py` (Marathi/Hindi/English numbers, Devanagari digits, weight correction).
- **API Integration Tests (`FastAPI TestClient`):** Every endpoint's 200/400/401/403/404/409 responses, credit-limit enforcement on `rate_change`, `assign_unmatched` + `undo` atomicity.
- **Security & Isolation Tests:** Farmer A vs Farmer B isolation, role enforcement on `/api/reset`, `/api/confirm`, `/api/settings`.
- **Frontend Tests (`node --test`):** Offline queue FIFO/retry/persistence (`test_queue.mjs`) + router/role-guard tests.
- **Docker & Persistence Tests (on host with Docker):** `docker compose up --build`, `/health` check, create lot -> `docker compose restart` -> verify lot persists in `mandi_data` volume.

---

## 20. Deployment Strategy

- **Local / Single-Yard On-Premise:** `docker compose up --build -d` with named volume `mandi_data:/data`, `MANDI_DB_PATH=/data/mandi.db`, `ENV=production`, `SECRET_KEY=<generated>`.
- **Reverse Proxy & HTTPS (Required for Web Speech API in production):** Browser `SpeechRecognition` requires a **secure context (HTTPS)** on non-localhost origins. Place Nginx or Caddy in front of port `8000` with TLS certificates (Let's Encrypt).
- **Backups:** Automated daily `sqlite3 /data/mandi.db ".backup '/backups/mandi-$(date +%F).db'"` cron job.
- **Scale Path:** Migrate to PostgreSQL (`DATABASE_URL`) when multiple concurrent munshis/weighmen require multi-worker Uvicorn scaling.

---

## 21. Final Definition of Done

1. Zero critical/high security or financial-integrity bugs remain.
2. All 18 required screens are implemented, responsive, and role-guarded.
3. Farmers authenticate securely and can only access their own records.
4. All rates, crops, farmers, and buyers are database-backed and configurable.
5. `python -m unittest` / `pytest` and `node --test` pass 100% with API, RBAC, and accounting regression tests.
6. `docker compose up --build` starts cleanly without paid API keys, passes `/health`, and persists data across restarts.

---

## Appendices

### A. Prioritized Task Checklist
- [ ] **P1:** Fix credit-limit bypass, `assign_unmatched` undo bug, negative payout guard, `/health`, `config.py`, `lot.js` error banner.
- [ ] **P2:** Normalized SQLite schema, WAL mode, migrations, remove global `S`/`BUYERS` caches.
- [ ] **P3:** Auth, RBAC, `#/login` screen, protect `/api/reset` & `/api/state`, farmer data isolation.
- [ ] **P4:** Configurable rates in DB, immutable settlement revisions, buyer payment recording.
- [ ] **P5:** Buyer, Farmer, and Crop management CRUD + dynamic parser dictionaries + daily reports.
- [ ] **P6:** Farmer-scoped lot details, transaction history, dispute reporting, printable patti/bill, real voice inquiry.
- [ ] **P7:** Optional server STT endpoint, weight correction command, `sw.js` network-first asset caching.
- [ ] **P8:** Harden `Dockerfile` & `docker-compose.yml`, add `.dockerignore`, run full QA & live Docker verification.

### B. Dependency Diagram

```mermaid
flowchart TD
    P1["P1: Critical Bugs, Config & Health"] --> P2["P2: Relational DB & Migrations"]
    P2 --> P3["P3: Auth, RBAC & Farmer Isolation"]
    P2 --> P4["P4: Configurable Engine & Immutable Ledger"]
    P3 --> P4
    P3 --> P5["P5: Farmers, Buyers, Crops & Reports"]
    P4 --> P5
    P3 --> P6["P6: Farmer Experience & Disputes"]
    P4 --> P6
    P5 --> P6
    P5 --> P7["P7: Voice & Offline Enhancements"]
    P1 --> P8["P8: Docker, Security & Final QA"]
    P6 --> P8
    P7 --> P8
```

### C. Critical Blockers Before Production Deployment
1. **No Authentication / RBAC** (anyone can wipe DB via `/api/reset` or read all data via `/api/state`).
2. **No Farmer Data Isolation** (public dropdown exposes all farmers' financial records).
3. **Credit-Limit Bypass** on settled lot rate changes (`app/ledger.py:406-431`).
4. **Hardcoded Financial Rates, Farmers, and Crops** (cannot operate in a real mandi).
5. **Unverified Docker Runtime & Missing `/health` / Non-Root Container**.

### D. Optional Improvements (Postponable)
- Automated WhatsApp Business API integration (current `wa.me` deep link is sufficient for MVP).
- Multi-shop / multi-mandi tenancy (`shop_id` isolation).
- PostgreSQL migration (SQLite with WAL handles single-shop mandi throughput cleanly).
- Noise-cancellation audio preprocessing / custom fine-tuned Marathi ASR model.
- Advance request workflow for farmers.

### E. Recommended Execution Order for Antigravity Agent
Execute strictly in dependency order: **P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8**, running the automated test suite after every package before moving to the next.
