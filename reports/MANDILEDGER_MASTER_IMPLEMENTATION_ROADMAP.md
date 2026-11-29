# MandiLedger — Master Implementation Roadmap

**Date:** 2026-11-29  
**Hackathon:** Scaler × Wispr Flow ("India Runs on Voice" — Small Businesses Track)  
**Cross-References:**
- [MANDILEDGER_CURRENT_STATE_AUDIT.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_CURRENT_STATE_AUDIT.md)
- [MANDILEDGER_FEATURE_COMPLETION_MATRIX.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_FEATURE_COMPLETION_MATRIX.md)
- [MANDILEDGER_RISK_AND_BUG_REGISTER.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_RISK_AND_BUG_REGISTER.md)
- [MANDILEDGER_TESTING_AND_ACCEPTANCE_PLAN.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_TESTING_AND_ACCEPTANCE_PLAN.md)

---

## 1. Execution Strategy (4-Stage Delivery Model)

Per project governance, implementation will **not** use package-by-package approval gates. It will execute as a single coordinated delivery pipeline:

1. **Phase A — Planning (Current Stage — Awaiting Approval):** Codebase audit, risk register, testing plan, and this master roadmap. **Stop after this phase for explicit user approval.**
2. **Phase B — Bulk Implementation:** Execute all approved workstreams (Workstreams W1–W7 below) in dependency order inside one continuous engineering pass without stopping for intermediate approvals.
3. **Phase C — Integrated Testing & Bug Fixing:** Execute the full layered suite (`MANDILEDGER_TESTING_AND_ACCEPTANCE_PLAN.md`), fix all regressions/integration errors, and iterate until 100% of acceptance criteria pass.
4. **Phase D — Final Verification:** Verify Docker build/run (`docker compose up --build`), `/health`, volume persistence across restarts, updated `README.md`, and end-to-end hackathon demo flow.

```mermaid
flowchart LR
    A["Phase A: Planning & Audit (Current)"] --> B["Phase B: Bulk Implementation (W1 → W7)"]
    B --> C["Phase C: Integrated Testing & Bug Fixing"]
    C --> D["Phase D: Final Verification & Demo Readiness"]
```

---

## 2. Scope Classification & Prioritization

| Tier | Definition | Included Work |
|------|------------|---------------|
| **P0 — Critical** | Security, financial correctness, core bug fixes, health check | Fix `BUG-01` (credit-limit bypass), `BUG-02` (`assign_unmatched` undo), `BUG-03` (negative net guard), `BUG-06` (role-guard `#/lot/:id`); add `config.py`, logging, `/health`; normalized SQLite schema + WAL; authentication + RBAC + farmer data isolation; verify Docker runtime. |
| **P1 — Essential** | Required for a complete, convincing mandi & hackathon demo | Configurable rates in DB (`settings`), immutable settlement revisions, Farmer/Buyer/Crop CRUD + dynamic parser integration, Buyer payment recording & credit limit editing, Farmer lot details + transaction history + real Marathi/Hindi voice inquiry, printable patti/bill (`@media print`), `.dockerignore` + hardened `Dockerfile`/`docker-compose.yml`, updated `README.md`. |
| **P2 — Important** | Strengthens usability, reliability, and polish | Weight correction voice/UI command, date-filtered daily ledger reports, farmer dispute reporting (`#/disputes`), `sw.js` network-first shell updates, `lot.js` / `review.js` error handling, responsive tablet/desktop breakpoint, `esc()` single-quote hardening. |
| **P3 — Optional (Deferred)** | Post-hackathon enhancements that must not delay submission | External paid STT HTTP integration (`ConfiguredSTTProvider` beyond optional hook), automated WhatsApp Business API (keep `wa.me` link), PostgreSQL migration, multi-shop tenancy, farmer advance requests. |

---

## 3. Architecture Assessment

### 3.1 Current Architecture
- **Frontend:** Vanilla ES-module SPA (`app/static/js/`) with hash router, 12 screens, glassmorphic mobile CSS (`440px`), Service Worker (`sw.js`), `localStorage` offline queue (`queue.js`), and browser Web Speech API (`voice.js`).
- **Backend:** FastAPI (`app/main.py`, 92 lines) calling a monolithic `app/ledger.py` (483 lines) that mixes SQLite persistence, global mutable dicts (`S`, `BUYERS`), business rules, command parsing, and slip formatting, alongside `engine.py` (`Decimal`) and `parser.py` (multilingual regex + `words_to_digits`).
- **Database:** SQLite storing `lots` and `unmatched` as JSON text blobs, `buyers` with `REAL` floats, and `undo_stack` full-DB JSON snapshots.

### 3.2 Proposed Final Architecture
Preserve the **Python + FastAPI + Vanilla ES-Module PWA + SQLite** stack (no unnecessary migration to React, Next.js, or PostgreSQL):

```
app/
├── main.py                  # FastAPI app, lifespan, routers, exception handlers, static mount
├── config.py                # Env-driven config (MANDI_DB_PATH, SECRET_KEY, DEMO_MODE, STT_API_KEY)
├── db.py                    # SQLite connection helper (WAL, foreign_keys, timeout) + migration runner
├── migrations/
│   └── 001_initial.sql      # Normalized tables + indexes
├── engine.py                # Pure Decimal settlement math + configurable rules + input validation
├── parser.py                # Pure multilingual voice/text parser accepting dynamic DB dictionaries
├── speech.py                # STTProvider interface (zero-key browser fallback default)
├── services/
│   ├── auth_service.py      # PBKDF2 hashing, HMAC-signed bearer/cookie tokens, RBAC dependencies
│   ├── auction_service.py   # Auction creation, farmer/buyer matching, lot edits, cancellation
│   ├── weighing_service.py  # Weighment recording, matching, unmatched queue, weight correction
│   ├── settlement_service.py# Atomic settlement, credit checks, immutable reversals, buyer payments
│   ├── directory_service.py # Farmer, Buyer, Crop, Settings CRUD + demo seeding
│   ├── dispute_service.py   # Farmer dispute creation & agent resolution
│   └── report_service.py    # Daily ledger summary, patti/bill rendering, CSV export
└── routers/
    ├── health.py            # GET /health
    ├── auth.py              # /api/auth/login, /logout, /me, /register-farmer (agent-only)
    ├── operations.py        # /api/state (role-scoped), /api/auction, /api/weight, /api/command, /api/confirm, /api/assign, /api/reset
    ├── directory.py         # /api/farmers, /api/buyers, /api/buyers/{id}/payments, /api/crops, /api/settings
    ├── farmer.py            # /api/farmer/dashboard, /lots, /lots/{id}, /history, /voice-query
    ├── disputes.py          # /api/disputes
    └── reports.py           # /api/reports/daily, /api/export.csv
```

### 3.3 Component Disposition
- **Preserve:** `engine.py` `Decimal` core (`ROUND_HALF_UP`), `parser.py` `words_to_digits()` and Devanagari translation, `queue.js` offline queue, `voice.js` Web Speech API wrapper, `styles.css` glassmorphism theme, `sw.js` PWA shell, existing test assertions.
- **Refactor:** Split monolithic `ledger.py` into `db.py` + domain `services/` + `routers/`; replace JSON-blob `lots` & global `S`/`BUYERS` caches with normalized SQLite queries; convert `farmer.js` and `lot.js` to authenticated, role-scoped views; update `sw.js` to network-first for JS/CSS.
- **Add:** `config.py`, `migrations/`, `auth_service.py`, `health.py`, CRUD routers/screens (`login.js`, `buyers.js`, `farmers.js`, `patti.js`, `farmer_lot.js`, `farmer_history.js`, `disputes.js`), printable `@media print` CSS, `.dockerignore`, API/RBAC/Docker tests.
- **Remove:** Global mutable `S` and `BUYERS` caches; public unauthenticated farmer dropdown (`#farmer-sel`) for farmer role; stray `{app/` in `.gitignore`.

---

## 4. Development Workstreams (Internal Order for Phase B)

```mermaid
flowchart TD
    W1["W1: Config, Logging, Health & Critical Bug Fixes (P0)"] --> W2["W2: Normalized SQLite Schema & WAL Persistence (P0)"]
    W2 --> W3["W3: Authentication, RBAC & Farmer Data Isolation (P0)"]
    W2 --> W4["W4: Configurable Accounting & Immutable Reversals (P0/P1)"]
    W3 --> W4
    W3 --> W5["W5: Business Operations — Farmers, Buyers, Crops & Reports (P1)"]
    W4 --> W5
    W3 --> W6["W6: Complete Multi-Screen UI, Farmer Portal & Disputes (P0/P1/P2)"]
    W4 --> W6
    W5 --> W6
    W5 --> W7["W7: Voice Polish, Offline Resilience & Docker Hardening (P0/P1/P2)"]
    W6 --> W7
```

---

### Workstream W1: Foundation, Config, Logging, Health Check & Critical Bug Fixes

1. **Objective:** Stabilize core correctness, remove critical accounting/undo bugs, and establish centralized configuration, logging, and health monitoring.
2. **Current State:** `ledger.init_db()` runs at import time (`main.py:8`, `ledger.py:483`); no `config.py`, no `logging`, no `/health`; `BUG-01`, `BUG-02`, `BUG-03`, `BUG-05`, `BUG-07` active.
3. **Features & Improvements Required:**
   - Central `app/config.py` reading `MANDI_DB_PATH`, `SECRET_KEY`, `DEMO_MODE`, `LOG_LEVEL`, `STT_API_KEY`.
   - FastAPI `lifespan` replacing import-time DB initialization; Python `logging` setup.
   - `GET /health` endpoint testing SQLite connectivity.
   - Input validation bounds (`rate > 0`, `weight > 0`, `crates > 0`, `advance >= 0`).
   - Fix `BUG-01` (credit-limit check on settled lot rate change), `BUG-02` (`assign_unmatched` atomic undo), `BUG-03` (negative `farmer_net` guard).
   - Clean up `.gitignore` stray `{app/`.
4. **Exact Files Affected:** `app/config.py` (new), `app/main.py`, `app/engine.py`, `app/ledger.py`, `.gitignore`, `tests/test_ledger.py`.
5. **Backend Changes:** Add lifespan, `/health`, logging, validation models, and bug fixes in settlement/command/assign paths.
6. **Frontend Changes:** Wire `#lot-cmd-say` and error handling in `lot.js` and `review.js` (completed fully with W6).
7. **Database Changes:** None yet (deferred cleanly to W2, or prepared for W2).
8. **Dependencies:** None (starting workstream).
9. **Technical Risks:** Refactoring `assign_unmatched` must preserve existing test behavior for queued unmatched weights.
10. **Security & Data-Integrity Considerations:** Prevents negative payouts, prevents credit-limit bypass, prevents lost unmatched weights on undo.
11. **Expected Outcome:** Clean startup, observable health status, zero critical accounting bugs.
12. **Measurable Acceptance Criteria:**
    - `GET /health` returns HTTP `200` `{"status": "ok", "db": "ok"}`.
    - Regression tests for `BUG-01`, `BUG-02`, `BUG-03` pass alongside all 16 existing Python tests.

---

### Workstream W2: Normalized SQLite Schema, Migrations & Concurrency Safety

1. **Objective:** Replace JSON-blob storage and unsafe global caches (`S`, `BUYERS`) with a normalized, relational, concurrency-safe SQLite database and integer-paise/Decimal precision.
2. **Current State:** `lots` and `unmatched` store JSON blobs; `buyers` stores `REAL`; `S` and `BUYERS` are module-level mutable dicts; `undo_stack` stores $O(N^2)$ full-DB snapshots; no migration runner.
3. **Features & Improvements Required:**
   - Create `app/db.py` with connection helper (`timeout=30.0`, `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`).
   - Create `app/migrations/001_initial.sql` and migration version table `schema_migrations`.
   - Normalized tables: `users`, `farmers`, `buyers`, `buyer_payments`, `crops`, `settings`, `lots`, `settlements`, `settlement_revisions`, `unmatched_weights`, `disputes`, `audit_log`.
   - Monetary values stored as `INTEGER` paise (1 INR = 100 paise) or exact `TEXT` Decimal strings—eliminating float drift.
   - Remove global `S` and `BUYERS` caches; decompose `app/ledger.py` into focused `services/` modules while keeping backwards-compatible facade functions if existing tests import `ledger`.
4. **Exact Files Affected:** `app/db.py` (new), `app/migrations/001_initial.sql` (new), `app/ledger.py`, `app/services/*` (new).
5. **Backend Changes:** Direct SQL queries inside transactions (`BEGIN IMMEDIATE` for writes); replace global dict reads with service calls.
6. **Frontend Changes:** None (API contracts kept compatible during transition).
7. **Database Changes:** Full normalized schema with foreign keys and indexes on `lots(farmer_id)`, `lots(buyer_id)`, `lots(status)`, `lots(created_at)`, `audit_log(lot_id)`.
8. **Dependencies:** W1.
9. **Technical Risks:** Existing unit tests (`tests/test_ledger.py`) inspect `ledger.S` and `ledger.BUYERS` directly (`ledger.S["lots"]["14"]`, `ledger.BUYERS["Suresh Traders"]`).
   - *Mitigation:* Either update test assertions cleanly in Phase C or provide compatibility read properties/facade in `ledger.py` until tests are migrated.
10. **Security & Data-Integrity Considerations:** Eliminates race conditions, ensures ACID transactions across lot + settlement + buyer outstanding updates, eliminates floating-point rounding drift.
11. **Expected Outcome:** Relational SQLite DB with WAL mode, migrations, and zero global mutable state.
12. **Measurable Acceptance Criteria:**
    - Clean DB initializes via migrations idempotently.
    - 8-thread concurrency test performs mixed auction/weight/read operations with zero `database is locked` errors and exact financial conservation.

---

### Workstream W3: Authentication, RBAC & Farmer Data Isolation

1. **Objective:** Secure every API endpoint and screen with real authentication, role-based access control, and strict per-farmer data isolation.
2. **Current State:** Zero authentication; role stored in `localStorage` (`ml_role`); public `farmer.js` `<select>` exposes all farmers; `POST /api/reset` unprotected; `lot.js` shows edit/cancel buttons to farmers.
3. **Features & Improvements Required:**
   - User accounts in `users` table supporting roles: `agent`, `munshi`, `weighman`, `farmer` (with optional `farmer_id` link).
   - PBKDF2-HMAC-SHA256 salted password/PIN hashing using Python stdlib `hashlib.pbkdf2_hmac` (zero heavy crypto build dependencies).
   - HMAC-SHA256 signed stateless bearer/HttpOnly-cookie session tokens (`app/services/auth_service.py`).
   - Endpoints: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, plus seeded demo users (Agent, Weighman, Farmers) with clearly displayed demo PINs when `DEMO_MODE=true`.
   - Strict FastAPI `Depends()` role guards:
     - `agent` / `munshi`: Auctions, review/confirm, ledger, buyers, farmers, crops, rate edits, cancellations, buyer payments, settings (agent-only for rates/reset).
     - `weighman`: Open lots view, weight recording, weigh history.
     - `farmer`: Strictly `/api/farmer/*` (own dashboard, own lots, own pattis, own disputes, own voice inquiry).
   - Protect `POST /api/reset` behind `agent` role + `DEMO_MODE=true`.
   - Frontend `#/login` screen (`login.js`), token/cookie storage, 401 redirect to login, and route guards in `router.js`.
4. **Exact Files Affected:** `app/services/auth_service.py` (new), `app/routers/auth.py` (new), `app/routers/operations.py`, `app/routers/farmer.py`, `app/static/js/screens/login.js` (new), `app/static/js/router.js`, `app/static/js/api.js`, `app/static/js/app.js`, `app/static/js/screens/role.js`, `app/static/js/screens/settings.js`.
5. **Backend Changes:** Auth middleware/dependencies, login/logout/me routes, scoped `/api/state` or dedicated role endpoints.
6. **Frontend Changes:** Login screen (with quick one-tap demo credential autofill ONLY when `DEMO_MODE=true` for hackathon convenience, plus real phone+PIN login), logout button in Settings, route role-enforcement.
7. **Database Changes:** `users` table (`id`, `username`, `phone`, `pin_hash`, `role`, `farmer_id`, `is_active`, `created_at`).
8. **Dependencies:** W2.
9. **Technical Risks:** Breaking offline queue sync if session token expires while offline.
   - *Mitigation:* Handle `401` during `syncQueue()` cleanly by keeping items queued and prompting re-login without losing local entries.
10. **Security & Data-Integrity Considerations:** Closes `SEC-01`, `SEC-02`, `SEC-03`, `BUG-06`. Farmers can never read or mutate another farmer's records.
11. **Expected Outcome:** Multi-user role-isolated application where each user sees and mutates only authorized resources.
12. **Measurable Acceptance Criteria:**
    - All unauthenticated API requests (except `/health`, `/api/auth/login`, `/api/speech/status`, and static shell) return `401`.
    - Farmer A cannot fetch Farmer B's lots (`403`/`404`).
    - Weighman receives `403` on `/api/auction`, `/api/command`, `/api/reset`.

---

### Workstream W4: Configurable Accounting Engine & Immutable Ledger Reversals

1. **Objective:** Make commission/hamali/crate/cess rates configurable in DB, ensure immutable reversal audit trails, and support buyer payment collection.
2. **Current State:** `SETTINGS` hardcoded (`6%`, `₹5/crate`) in `engine.py`; settled lot rate changes mutate lot JSON in place; no buyer payments.
3. **Features & Improvements Required:**
   - DB-backed `settings` table (`commission_pct`, `hamali_per_crate`, `crate_fee_per_crate`, `mandi_cess_pct`, `min_confidence`).
   - Snapshot applied rates onto each `settlement` row so changing settings never retroactively alters past settlements.
   - Immutable `settlement_revisions` / `audit_log` recording `actor_id`, `reason`, `old_values_json`, `new_values_json`, and reversal entries when rate changes, weight corrections, or cancellations occur.
   - Buyer payment collection (`POST /api/buyers/{id}/payments`) reducing `outstanding` atomically with `buyer_payments` ledger entries.
   - Explicit credit-limit re-validation on rate/weight increases (`BUG-01`) and negative payout guard (`BUG-03`).
4. **Exact Files Affected:** `app/engine.py`, `app/services/settlement_service.py` (new), `app/routers/directory.py` (settings & payments), `app/static/js/screens/settings.js`.
5. **Backend Changes:** Settings load/update service, settlement revision history, payment recording, updated `slips()` reflecting configurable breakdown lines.
6. **Frontend Changes:** Rate configuration form in `settings.js`, buyer payment form, revision history display on `lot.js`.
7. **Database Changes:** `settings`, `settlements`, `settlement_revisions`, `buyer_payments` tables.
8. **Dependencies:** W2, W3.
9. **Technical Risks:** Existing test `test_example_settlement` expects default 6% and ₹5/crate.
   - *Mitigation:* Keep `SETTINGS` as default seed/fallback in `engine.settle(..., settings=...)`.
10. **Security & Data-Integrity Considerations:** Every rupee change has a deterministic `Decimal` calculation, an immutable audit record, and an authenticated actor.
11. **Expected Outcome:** Real mandi-configurable accounting engine with full financial auditability.
12. **Measurable Acceptance Criteria:**
    - Rate changes in Settings affect new lots without altering historical settled lots.
    - Buyer payment reduces buyer `outstanding` accurately in `Decimal`/paise.
    - Rate increase beyond buyer limit triggers `needs_review` (`credit_limit`).

---

### Workstream W5: Business Operations — Farmers, Buyers, Crops & Reports

1. **Objective:** Replace hardcoded dictionaries (`FARMERS`, `DEFAULT_BUYERS`, `CROPS`) with full DB-backed directory management and daily operational reporting.
2. **Current State:** 3 farmers, 2 buyers, 3 crops hardcoded; no management UIs; `ledger.js` has no date filter.
3. **Features & Improvements Required:**
   - **Farmer Management:** CRUD API (`/api/farmers`) + `#/farmers` screen (`farmers.js`) — name, phone, village, PIN/login creation, voice aliases (English + Devanagari).
   - **Buyer Management:** CRUD API (`/api/buyers`) + `#/buyers` screen (`buyers.js`) — name, phone, credit limit, current outstanding, record payment button, payment history.
   - **Crop Dictionary Management:** CRUD API (`/api/crops`) + UI section in Settings or Directory — normalized English name + Marathi/Hindi/Romanized aliases (seeded with 10+ common Maharashtra mandi crops: Tomato, Onion, Potato, Soybean, Wheat, Pomegranate, Grapes, Green Chilli, Brinjal, Okra).
   - **Dynamic Parser Binding:** `auction_service` passes live DB farmers, buyers, and crops (with aliases) into `parser.py` on every parse.
   - **Daily Operational Reports:** Date-filtered ledger summary (`GET /api/reports/daily?date=YYYY-MM-DD`) and date-filtered `GET /api/export.csv`.
4. **Exact Files Affected:** `app/services/directory_service.py`, `app/services/report_service.py`, `app/routers/directory.py`, `app/routers/reports.py`, `app/parser.py`, `app/static/js/screens/farmers.js` (new), `app/static/js/screens/buyers.js` (new), `app/static/js/screens/ledger.js`.
5. **Backend Changes:** Directory CRUD endpoints, report aggregation queries, dynamic `CROPS` / `FARMERS` / `BUYERS` matching in `parser.py`.
6. **Frontend Changes:** New `#/farmers` and `#/buyers` screens, date filter + daily summary totals on `#/ledger`.
7. **Database Changes:** Populated `farmers`, `buyers`, `crops` tables with aliases JSON/table and seed data.
8. **Dependencies:** W3, W4.
9. **Technical Risks:** Dynamic crop/farmer matching could slow down or collide if aliases overlap.
   - *Mitigation:* Deterministic longest-alias-first matching, flagging multiple farmer matches as `farmer_ambiguous`.
10. **Security & Data-Integrity Considerations:** Only `agent`/`munshi` can create/edit farmers, buyers, and crops; farmers cannot modify credit limits or directories.
11. **Expected Outcome:** Agents can onboard real farmers, buyers, and seasonal crops and immediately speak their names in auctions.
12. **Measurable Acceptance Criteria:**
    - Adding a new farmer `"Ganesh Shirur"` and crop `"Soybean"` (`सोयाबीन`) via API/UI makes `"Lot 25, Ganesh Shirur, सोयाबीन, rate 55, buyer Suresh Traders"` parse with zero missing fields.

---

### Workstream W6: Complete Multi-Screen UI, Farmer Portal, Printable Receipts & Disputes

1. **Objective:** Complete all 18 target UI screens, isolate the farmer experience, implement printable pattis/bills, and add farmer dispute reporting.
2. **Current State:** 12 screens exist; missing Login, Buyers, Farmers, dedicated Patti/Bill print view, Farmer Lot Details, Farmer Transaction History, and Dispute Reporting; `lot.js` exposes edit/cancel to farmers; `farmer.js` voice button is a stub.
3. **Features & Improvements Required:**
   - **Role-Based Navigation & Guards:** `router.js` blocks unauthorized routes per role (`agent`/`munshi` vs `weighman` vs `farmer`).
   - **Farmer Screens (Strictly Scoped):**
     - `#/farmer` (`farmer.js`): Authenticated personal dashboard (no dropdown!), payout summary, pending/settled counts, working Marathi/Hindi/English voice inquiry parsing (`"माझा हिशोब"`, `"लॉट १४"`, `"pending"`).
     - `#/farmer/lot/:id` (`farmer_lot.js`): Read-only itemized patti breakdown, timeline, WhatsApp share, print receipt button, and "Report Issue / Dispute" action.
     - `#/farmer/history` (`farmer_history.js`): Filterable transaction & payout history.
     - `#/disputes` (`disputes.js`): Farmers file/view disputes on their own lots; Agents view/resolve all disputes.
   - **Printable Patti & Bill (`#/patti/:id` / `patti.js` + `@media print` in `styles.css`):** Clean formatted receipt view for printing or "Save as PDF" via browser print dialog.
   - **Responsive Polish & Error Handling:** Desktop/tablet max-width enhancement (`@media (min-width: 768px)`), wired `#lot-cmd-say` error banner (`BUG-05`), pending-button states preventing double-clicks.
4. **Exact Files Affected:** `app/routers/farmer.py`, `app/routers/disputes.py`, `app/services/dispute_service.py`, `app/static/js/app.js`, `app/static/js/router.js`, `app/static/js/ui.js`, `app/static/js/screens/{farmer.js,lot.js,ledger.js,settings.js}` + new `{login.js,buyers.js,farmers.js,patti.js,farmer_lot.js,farmer_history.js,disputes.js}`, `app/static/styles.css`.
5. **Backend Changes:** Scoped farmer endpoints, dispute CRUD/resolution endpoints, farmer voice-query endpoint/parser.
6. **Frontend Changes:** 7 new screen modules, updated navigation bar per role, `@media print` CSS.
7. **Database Changes:** `disputes` table (`id`, `lot_id`, `farmer_id`, `reason`, `status`, `resolution_note`, `created_at`, `resolved_at`, `resolved_by`).
8. **Dependencies:** W3, W4, W5.
9. **Technical Risks:** Navigation clutter on 440px mobile bottom bar if too many tabs are added.
   - *Mitigation:* Keep bottom nav to ≤ 5 primary items per role; place secondary agent screens (Buyers, Farmers, Disputes, Settings) in Home quick-links or a clean Directory/Settings hub.
10. **Security & Data-Integrity Considerations:** Eliminates `BUG-06` and `SEC-02`; disputes cannot directly alter financial numbers without agent review/settlement revision.
11. **Expected Outcome:** All 18 target screens implemented, mobile-first + printable, with genuine farmer autonomy and transparency.
12. **Measurable Acceptance Criteria:**
    - Every one of the 18 target screens renders cleanly with zero console errors.
    - Farmer voice inquiry returns localized Marathi/Hindi/English responses matching actual DB data.
    - Print preview on `#/patti/:id` renders a clean patti & buyer bill without navigation chrome.

---

### Workstream W7: Voice Polish, Offline Resilience & Docker Hardening

1. **Objective:** Add weight correction voice/UI commands, improve offline Service Worker caching, harden Docker configuration, and update documentation for hackathon readiness.
2. **Current State:** No weight correction command; `sw.js` cache-first serves stale assets; `Dockerfile` runs as root without `HEALTHCHECK`; no `.dockerignore`; `docker-compose.yml` lacks healthcheck/env/restart; `README.md` is outdated; Docker runtime UNVERIFIED.
3. **Features & Improvements Required:**
   - **Voice & Parser Polish:** Support weight correction (`"lot 14 weight 350 kilo"` / `"लॉट १४ वजन ३५० किलो"`), unit conversion (`quintal` → ×100 kg), and fuzzy name suggestions on partial matches. Keep `ConfiguredSTTProvider` cleanly optional (`STT_API_KEY` optional, zero mandatory keys).
   - **Offline Resilience:** Update `sw.js` to network-first for JS/CSS/HTML assets (falling back to cache when offline) and increment cache key (`mandiledger-v3`); handle auth-required errors gracefully in `syncQueue()`.
   - **Docker Hardening:**
     - Create `.dockerignore` (`.git`, `tests`, `data`, `__pycache__`, `*.db`, `*.md` except docs if needed).
     - Harden `Dockerfile`: non-root user `appuser`, pre-created `/data` owned by `appuser`, `EXPOSE 8000`, `HEALTHCHECK` calling `/health`.
     - Update `docker-compose.yml`: `environment:` (`MANDI_DB_PATH=/data/mandi.db`, `DEMO_MODE=true`), `restart: unless-stopped`, `healthcheck:`.
   - **Documentation:** Update `README.md` accurately (architecture, demo credentials, WisprFlow context, Docker instructions, backup command, HTTPS guidance for mobile microphone).
4. **Exact Files Affected:** `app/parser.py`, `app/services/weighing_service.py`, `app/static/sw.js`, `app/static/js/api.js`, `app/static/js/voice.js`, `Dockerfile`, `docker-compose.yml`, `.dockerignore` (new), `README.md`, `requirements.txt` (+ `requirements-dev.txt`).
5. **Backend Changes:** Weight correction command handler with credit-limit re-check and audit logging; optional `quintal` parsing.
6. **Frontend Changes:** `sw.js` network-first update, secure-context warning in `voice.js`, auth-aware offline sync in `api.js`.
7. **Database Changes:** None.
8. **Dependencies:** W1–W6.
9. **Technical Risks:** `sw.js` changes require proper cache invalidation so users don't get stuck on `mandiledger-v2`.
10. **Security & Data-Integrity Considerations:** Non-root container prevents host privilege escalation; `SECRET_KEY` auto-persisted or env-injected cleanly without crashing on zero-config `docker compose up --build`.
11. **Expected Outcome:** Production-hardened, Docker-ready, well-documented, hackathon-demoable application.
12. **Measurable Acceptance Criteria:**
    - `docker compose up --build` succeeds cleanly, `/health` reports `healthy`, container runs as non-root, and data persists across `docker compose down && docker compose up -d`.

---

## 5. Deep-Dive Technical Plans

### A. Feature Completion Matrix
*Full 90-feature verification matrix is in [MANDILEDGER_FEATURE_COMPLETION_MATRIX.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_FEATURE_COMPLETION_MATRIX.md).*  
Summary baseline: **38** Fully implemented | **14** Implemented but incomplete | **6** Implemented but defective | **9** Partially implemented | **22** Not implemented | **1** Cannot be verified (Docker runtime).

### B. Security Plan
- **Authentication:** `POST /api/auth/login` validates `username`/`phone` + `pin` against PBKDF2-HMAC-SHA256 hashes in `users`. Returns HMAC-SHA256 signed token (stored in `HttpOnly` cookie AND/OR `Authorization: Bearer` header for SPA/API compatibility).
- **Session / Token Security:** `SECRET_KEY` loaded from environment; if unset in dev/demo mode, generated and persisted safely in `/data/.secret_key` (with warning logged) so tokens survive worker reloads without committing secrets to git.
- **Authorization & Role Isolation:** FastAPI dependency `require_role(*roles)` enforces permissions per endpoint. Farmer routes verify `lot.farmer_id == current_user.farmer_id`.
- **Farmer Data Privacy:** Public farmer dropdown removed for farmer sessions. `/api/state` replaced/scoped so farmers only ever receive their own lots, totals, and disputes.
- **API & Input Protection:** Pydantic validators enforce positive `rate`, `weight`, `crates`, non-negative `advance`, confidence `0.0..1.0`. Parameterized SQL queries preserved everywhere; `esc()` updated to escape `'`.
- **Financial & Admin Protection:** `POST /api/reset` requires `agent` role + `DEMO_MODE=true`. Settled records cannot be silently deleted; corrections append immutable revision records.

### C. Accounting Correctness Plan
- **Arithmetic:** All calculations use `decimal.Decimal` (`ROUND_HALF_UP` to `0.01`), stored in SQLite as integer paise (`int(d * 100)`) or exact `TEXT` Decimal strings—never `REAL` float.
- **Formula:**
  - $\text{gross} = \text{round}_2(\text{rate} \times \text{weight\_kg})$
  - $\text{commission} = \text{round}_2(\text{gross} \times \text{commission\_pct} / 100)$
  - $\text{hamali} = \text{round}_2(\text{crates} \times \text{hamali\_per\_crate})$
  - $\text{crate\_fee} = \text{round}_2(\text{crates} \times \text{crate\_fee\_per\_crate})$
  - $\text{mandi\_cess} = \text{round}_2(\text{gross} \times \text{mandi\_cess\_pct} / 100)$
  - $\text{farmer\_net} = \text{round}_2(\text{gross} - \text{commission} - \text{hamali} - \text{crate\_fee} - \text{advance})$
  - $\text{buyer\_bill} = \text{round}_2(\text{gross} + \text{mandi\_cess})$ (default `mandi_cess_pct = 0` to preserve existing Rs 14,280.00 test expectations unless configured).
- **Negative Payout Policy (`BUG-03`):** Never silently clamp `advance` or `farmer_net`. If `advance > (gross - commission - hamali - crate_fee)`, block automatic settlement and flag `advance_exceeds_net` (`needs_review`) so the agent explicitly resolves or adjusts the advance.
- **Credit Limit Enforcement (`BUG-01`):** Check `buyer.outstanding + delta_bill > buyer.limit` both on initial settlement AND on any rate/weight edit to a settled lot (unless re-approved by agent).
- **Reversals & Corrections:** Any rate change, weight correction, or cancellation on a settled lot records an immutable `settlement_revisions` entry (`old_settlement`, `new_settlement`, `delta_buyer_bill`, `actor_id`, `reason`) and updates `buyer.outstanding` inside the same ACID transaction.

### D. Voice and Offline Strategy
- **Speech Recognition:** Zero-key browser `SpeechRecognition` (`mr-IN`, `hi-IN`, `en-IN`) remains the primary engine so the app starts without paid keys. Optional `STTProvider` hook preserved for future server audio transcription.
- **Multilingual Number & Entity Parsing:** Preserve `words_to_digits()` (182+ English, Romanized, and Devanagari number words + scales) and Devanagari numeral translation. Feed live DB farmers, buyers, and crops (with Devanagari/Marathi/Hindi aliases) dynamically into `parser.py`. Add `"quintal"` (`× 100 kg`) conversion and weight correction commands.
- **Confidence & Confirmation:** Confidence `< 0.80` never guesses and prompts `"repeat"`. All parsed bids/weights display a read-back card + `speechSynthesis` audio confirmation + one-tap edit/cancel.
- **Typed Fallback & Offline Queue:** Typed input + sample chips always available. When offline, push-to-talk disables clearly (`"Voice needs signal"`) and typed entries queue in `localStorage` (`ml_offline_queue_v1`), syncing FIFO on reconnect (`syncQueue()`). If a queued entry fails validation (`repeat`) or hits `401` (expired session), it remains safely in the queue with clear status rather than silently dropping data.

### E. Testing Strategy
*Full test inventory and acceptance criteria are in [MANDILEDGER_TESTING_AND_ACCEPTANCE_PLAN.md](file:///c:/Users/Dell/Desktop/MandiLedger/MANDILEDGER_TESTING_AND_ACCEPTANCE_PLAN.md).*
- Add `httpx` / `pytest` (or `unittest` + `FastAPI TestClient`) covering unit, API integration, database concurrency, accounting invariants (`AC-01`–`AC-08`), security/RBAC (`SEC-T01`–`SEC-T08`), all 5 bug regressions, JS queue/frontend logic (`node --test`), and live Docker persistence.

### F. Deployment Strategy
- **Dockerfile:** `python:3.12-slim`, non-root `appuser`, `/data` volume ownership, `EXPOSE 8000`, `HEALTHCHECK` (`python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"`), single-worker Uvicorn (optimal for SQLite WAL; scale-out path via PostgreSQL documented).
- **Docker Compose:** `docker compose up --build` exposes `http://localhost:8000`, mounts `mandi_data:/data`, sets `MANDI_DB_PATH=/data/mandi.db`, `DEMO_MODE=true`, `restart: unless-stopped`, and `healthcheck`. *(Note: Live Docker execution remains UNVERIFIED until Phase D on host.)*
- **Production Operations:** Document Caddy/Nginx HTTPS reverse proxy (required for Web Speech API mic permissions on non-localhost devices) and SQLite online `.backup` cron command.

### G. WisprFlow Hackathon Demonstration Strategy
**Positioning:** MandiLedger directly addresses Track 4 (**Small Businesses** — voice-driven bookkeeping & automation) of *India Runs on Voice*, built by dictating specs/code/docs via Wispr Flow while delivering an end-to-end voice-first experience to mandi floor users.

**3-Minute Live Demo Script:**
1. **Setup & Login (0:00–0:25):** Open `http://localhost:8000`. Show mobile-first Marathi/Hindi/English onboarding and secure role login (Agent, Weighman, Farmer).
2. **Voice Auction Entry (0:25–1:00):** Logged in as Agent, press & hold mic: *"Lot 14, Ramesh Baramati, tamatar, rate 42 rupees, buyer Suresh Traders, 5000 advance"*. Show live transcript, deterministic read-back card, and audio confirmation. Also demo a spoken Marathi/Hindi phrase (*"लॉट १६, सुनीता पवार, कांदा, दर पस्तीस, खरेदीदार सुरेश ट्रेडर्स"*).
3. **Exception Handling & No-Guessing Guardrail (1:00–1:30):** Speak *"Lot 5, Ramesh..."* → system detects two farmers named Ramesh and asks to confirm (`Ramesh Baramati` vs `Ramesh Indapur`). Speak with low confidence or missing rate → system refuses to guess.
4. **Weighman Scale & Deterministic Settlement (1:30–2:05):** Switch to Weighman account. Speak *"Lot 14, 18 crate, 340 kilo"* → matches Lot 14, deterministic `Decimal` engine calculates Gross ₹14,280 − 6% Commission ₹856.80 − Hamali ₹90 − Advance ₹5,000 = **Net Farmer Payout ₹8,333.20**, updates buyer credit bar, and generates printable Patti & Buyer Bill. Also demo unmatched weight *"Lot 99..."* queued safely for review.
5. **Farmer Transparency & Offline Sync (2:05–3:00):** Log in as Farmer (`Ramesh Baramati`). Show isolated dashboard (cannot see Sunita's lots or edit rates), tap **"Ask: mera hisaab"** in Marathi/Hindi, print patti / share on WhatsApp, and briefly toggle offline mode to show typed entry queuing and auto-syncing on reconnect.
