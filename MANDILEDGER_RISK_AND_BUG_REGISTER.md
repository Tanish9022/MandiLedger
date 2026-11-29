# MandiLedger — Risk and Bug Register

**Date:** 2026-11-29 | **Method:** Verified against source code and test runs  
**Severity Scale:** `CRITICAL` | `HIGH` | `MEDIUM` | `LOW` | `TRIVIAL`  
**Priority Scale:** `P0 (Critical)` | `P1 (Essential)` | `P2 (Important)` | `P3 (Optional)`

---

## 1. Confirmed Bugs

### BUG-01: Credit-Limit Validation Bypass on Settled Lot Rate Change
- **Severity:** `HIGH` (Financial Integrity)
- **Priority:** `P0`
- **Affected Files:** [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L406-L431), [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L205-L216)
- **Description:** `_credit_issue()` is only checked inside `_refresh()` when `not lot["settlement"]`. When `command("lot <id> rate <new_rate>")` is invoked on an already-settled lot (`if lot.get("settlement"):`), it calls `settle(new_rate, ...)` directly and adds `new_s["buyer_bill"] - old_s["buyer_bill"]` to `buyer["outstanding"]` without checking whether the new `buyer_bill` pushes the buyer over `limit_amt` (even if the lot was never approved for credit override, or if the override was for a smaller amount).
- **Reproduction Scenario:**
  1. Create an auction with `Patil Fruits` (limit `15000`, outstanding `12000`) for `Lot 20`, rate `10`.
  2. Weigh `200 kg` (`buyer_bill = 2000`; `12000 + 2000 = 14000 <= 15000`) → lot auto-settles without credit review.
  3. Run `POST /api/command` with `{"text": "lot 20 rate 50"}` (`buyer_bill` jumps to `10000`, pushing `Patil Fruits` outstanding to `22000 > 15000`).
  4. Observed outcome: Lot stays `settled` and buyer exceeds limit with zero review block.
- **Recommended Solution:** In `command()` rate-change handler, compute the delta and check credit limit whenever `new_s["buyer_bill"] > old_s["buyer_bill"]` and the buyer's projected outstanding exceeds `limit` (unless explicitly re-approved via confirmation).

### BUG-02: `assign_unmatched` Breaks Undo Atomicity
- **Severity:** `MEDIUM` (Data Integrity)
- **Priority:** `P0`
- **Affected Files:** [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L321-L331)
- **Description:** `assign_unmatched(index, lot_id)` deletes the unmatched row from SQLite and commits (`c.commit()` at line 330) *before* calling `add_weight(...)` (line 331). Because `add_weight()` pushes its undo snapshot *after* the delete was already committed, executing `command("undo")` restores `lots` and `buyers` to the state *after* the unmatched entry was deleted—permanently losing the unmatched weight record. Furthermore, if `assign_unmatched` is invoked for a lot that already has weight or doesn't exist, `add_weight` re-inserts a *reformatted* synthetic string (`f"lot {lot_id} {p['crates']} crate {p['weight']} kilo"`), losing the original spoken transcript `text` and pushing a separate undo entry.
- **Reproduction Scenario:**
  1. Call `add_weight("Lot 99, 5 crate, 100 kilo")` (creates unmatched entry).
  2. Create open `Lot 14`, then call `assign_unmatched(0, "14")`.
  3. Call `command("undo")`.
  4. Observed outcome: `Lot 14` reverts to awaiting weight, but the unmatched queue is now empty instead of restoring the Lot 99 unmatched entry.
- **Recommended Solution:** Perform the entire `assign_unmatched` operation inside a single SQLite transaction: push a single undo snapshot *before* deleting from `unmatched` and applying the weight to the target lot, and reject invalid/already-weighed target lots cleanly without deleting the unmatched record.

### BUG-03: Negative `farmer_net` Allowed When Advance Exceeds Net Proceeds
- **Severity:** `MEDIUM` (Financial Correctness)
- **Priority:** `P0`
- **Affected Files:** [app/engine.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/engine.py#L12-L19), [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L218)
- **Description:** `settle()` calculates `net = q(gross - commission - hamali - adv)` without validating inputs (`rate > 0`, `weight_kg > 0`, `crates >= 0`, `advance >= 0`) or handling cases where `advance > (gross - commission - hamali)`. A negative `farmer_net` (e.g., `-2000.00`) is silently saved as a "Pay farmer" payout and rendered on the patti (`Pay farmer: Rs -2000.00`).
- **Reproduction Scenario:**
  1. Auction `Lot 8` with `rate 10`, `5000 advance`.
  2. Weigh `100 kg`, `5 crates` (`gross = 1000`, `commission = 60`, `hamali = 25`, `advance = 5000`).
  3. Observed outcome: `farmer_net` becomes `-4085.0`.
- **Recommended Solution:** Enforce positive numeric validation on `rate`, `weight`, `crates`, and non-negative `advance`; when `advance > (gross - commission - hamali)`, either flag a `negative_payout` review issue (requiring agent confirmation / carrying balance as recoverable advance) or reject/warn explicitly rather than silently emitting a negative payout patti. Never silently clamp `advance` or `farmer_net`.

### BUG-04: Farmer Voice Inquiry Is a Non-Functional Stub
- **Severity:** `LOW` (Product / Hackathon Demo UX)
- **Priority:** `P1`
- **Affected Files:** [app/static/js/screens/farmer.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/farmer.js#L84-L100)
- **Description:** The `#ask-hisaab` microphone button attaches `attachHoldToTalk` with `onTranscript: () => showAndSpeak()`. It completely ignores the spoken transcript and language, always displaying and speaking the exact same hardcoded English string (`"${selected}: ${settled.length} settled, ${waiting.length} waiting. Total payout ${total.toFixed(2)} rupees."`).
- **Reproduction Scenario:**
  1. Open Farmer role (`#/farmer`), hold `#ask-hisaab`, and ask `"Lot 14 status"` or `"माझा हिशोब"` in Marathi.
  2. Observed outcome: Spoken input is ignored; generic English total summary plays.
- **Recommended Solution:** Parse the transcript for lot number, status/patti keywords, or summary intent in Marathi/Hindi/English (via backend or lightweight parser) and respond with localized read-back in the selected language (`mr-IN`, `hi-IN`, `en-IN`).

### BUG-05: Unused Error Banner & Unhandled Promise Rejections in Lot Screen
- **Severity:** `LOW` (UX / Reliability)
- **Priority:** `P1`
- **Affected Files:** [app/static/js/screens/lot.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/lot.js#L85-L109), [app/static/js/screens/review.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/review.js#L73-L96)
- **Description:** `lot.js` renders `<div id="lot-cmd-say" class="say-banner hidden">` (line 85) but never populates it. When `#lot-rate-btn` or `#lot-cancel-btn` calls `api.command(...)`, it neither checks `res.status === "repeat"` nor wraps the call in `try/catch`, immediately calling `renderLot(root, params)` even if the command failed or network dropped. Similarly, `review.js` button handlers (`confirm`, `assign`) lack `try/catch` and disable-while-pending guards, allowing double-clicks.
- **Reproduction Scenario:**
  1. Go to `#/lot/14`, enter an invalid/negative rate or lose network connectivity, and click `Update rate`.
  2. Observed outcome: Unhandled promise rejection in console or page re-renders silently without showing `#lot-cmd-say` error feedback.
- **Recommended Solution:** Wrap async UI actions in `try/catch`, disable buttons during flight, display server `res.say` or error messages in `#lot-cmd-say`, and prevent silent re-renders on `repeat` responses.

### BUG-06: Farmer Role Can Mutate/Cancel Lots via `#/lot/:id`
- **Severity:** `HIGH` (Authorization / Financial Integrity)
- **Priority:** `P0`
- **Affected Files:** [app/static/js/screens/farmer.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/farmer.js#L102-L104), [app/static/js/screens/lot.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/lot.js#L83-L109)
- **Description:** In `farmer.js`, clicking a lot title navigates to `#/lot/<id>`. `lot.js` unconditionally renders the "Quick correction" card (`Update rate` and `Cancel lot`) regardless of role, allowing a user in the `farmer` (or `weighman`) role to modify rates or cancel settled lots.
- **Reproduction Scenario:**
  1. Select `Farmer` role, click any lot link on `#/farmer`.
  2. Observed outcome: `Update rate` and `Cancel lot` buttons are visible and functional.
- **Recommended Solution:** Implement backend RBAC on `/api/command` (only `agent`/`munshi` roles permitted) AND separate `#/farmer/lot/:id` (read-only farmer patti/dispute view) from agent `#/lot/:id`.

### BUG-07: Syntax Typo in `.gitignore`
- **Severity:** `TRIVIAL`
- **Priority:** `P2`
- **Affected Files:** [.gitignore](file:///c:/Users/Dell/Desktop/MandiLedger/.gitignore#L6)
- **Description:** Line 6 contains `{app/`, which is a stray character typo.
- **Recommended Solution:** Remove `{app/` from `.gitignore`.

---

## 2. Technical Risks

### TECH-01: Global Mutable Cache (`S`, `BUYERS`) & SQLite Concurrency
- **Severity:** `MEDIUM`
- **Priority:** `P0`
- **Affected Files:** [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L25-L26), [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L49-L56), [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L91-L115)
- **Impact:** FastAPI runs synchronous `def` routes in a threadpool, and multi-worker Uvicorn spawns separate OS processes. Module-level `S` and `BUYERS` dicts go stale across processes and race across threads. Furthermore, `sqlite3.connect(_db_path())` uses default timeout and rollback journal mode, risking `sqlite3.OperationalError: database is locked` under concurrent auction/weighment submissions.
- **Mitigation:** Remove global `S` and `BUYERS` caches; query SQLite directly per request using `timeout=30.0`, `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, and explicit transaction boundaries (`BEGIN IMMEDIATE` for writes).

### TECH-02: JSON-Blob Database Schema Prevents Indexing and Migrations
- **Severity:** `MEDIUM`
- **Priority:** `P1`
- **Affected Files:** [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L59-L88)
- **Impact:** `lots` and `unmatched` store all fields inside a single `data TEXT` JSON column. This prevents SQL filtering by date, farmer, buyer, or status, prevents foreign-key integrity, and makes adding fields (like `payment_status`, `farmer_id`, `created_at`) fragile. Meanwhile, `undo_stack` stores full-database JSON snapshots (`_push_undo`), causing $O(N^2)$ storage growth over time.
- **Mitigation:** Normalize SQLite schema (`users`, `farmers`, `buyers`, `crops`, `settings`, `lots`, `settlements`, `buyer_payments`, `disputes`, `unmatched_weights`, `audit_log`) with versioned SQL migrations executed on startup. Replace full-DB snapshots with structured reversal/audit records.

### TECH-03: Hardcoded Domain Dictionaries (Farmers, Buyers, Crops)
- **Severity:** `HIGH`
- **Priority:** `P1`
- **Affected Files:** [app/ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/ledger.py#L15-L23), [app/parser.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/parser.py#L11-L13)
- **Impact:** Only 3 farmers (`Ramesh Baramati`, `Ramesh Indapur`, `Sunita Pawar`), 2 seeded buyers, and 3 crops (`Tomato`, `Onion`, `Potato`) exist. Users cannot onboard real mandi participants or seasonal crops without editing Python source code.
- **Mitigation:** Move `farmers`, `buyers`, and `crops` (with Marathi/Hindi/English alias lists) into SQLite tables with management APIs and UI screens, feeding live lists into `parser.py`.

### TECH-04: No `/health` Endpoint or Structured Application Config/Logging
- **Severity:** `MEDIUM`
- **Priority:** `P0`
- **Affected Files:** [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py#L1-L92)
- **Impact:** Docker health checks and uptime monitors have no `/health` endpoint to verify FastAPI + SQLite connectivity. No `logging` configuration exists for debugging production/demo errors. `ledger.init_db()` runs at import time instead of FastAPI `lifespan`.
- **Mitigation:** Add `app/config.py`, configure Python `logging`, move DB initialization/migrations into FastAPI `lifespan`, and expose `GET /health` checking SQLite `SELECT 1`.

### TECH-05: Unbounded `/api/state` Payload & Lack of Input Bounds
- **Severity:** `MEDIUM`
- **Priority:** `P1`
- **Affected Files:** [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py#L32-L44), [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py#L11-L30)
- **Impact:** `GET /api/state` loads every lot and every audit entry ever created into memory and serializes it in one response. Also, Pydantic models accept `confidence: float` outside `[0, 1]` and parser accepts `rate <= 0` or `weight <= 0`.
- **Mitigation:** Add query filters (date/status/limit) or role-scoped endpoints (`/api/farmer/lots`, `/api/lots`, `/api/audit`) and add strict positive validation on financial/quantity fields (`rate > 0`, `weight > 0`, `crates > 0`, `advance >= 0`).

### TECH-06: Cache-First Service Worker Risks Stale Frontend Deployments
- **Severity:** `LOW`
- **Priority:** `P2`
- **Affected Files:** [app/static/sw.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/sw.js#L1-L56)
- **Impact:** `sw.js` serves cached assets indefinitely (`if (cached) return cached;`) without checking the network for updated JS/CSS until `CACHE` version string is manually bumped.
- **Mitigation:** Switch shell JS/CSS/HTML requests to a network-first (falling back to cache when offline) or stale-while-revalidate strategy while keeping offline fallback intact.

---

## 3. Security Risks

### SEC-01: Complete Absence of Authentication & Session Management
- **Severity:** `CRITICAL`
- **Priority:** `P0`
- **Affected Files:** [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py), [app/static/js/ui.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/ui.js#L23-L37)
- **Threat Model:** Any client on the network can access every API endpoint without credentials. Roles (`agent`, `weighman`, `farmer`) are purely client-side `localStorage` strings (`ml_role`). Anyone can call `POST /api/reset` to permanently wipe all mandi accounting records.
- **Recommended Solution:** Implement token/cookie-based authentication (HMAC-signed JWT or signed HTTP-only/bearer session token with PBKDF2-HMAC-SHA256 hashed PINs/passwords), `SECRET_KEY` configuration (auto-generated ephemeral or env-configured, never hardcoded), `#/login` screen, and FastAPI `Depends()` guards on all mutating and sensitive read routes.

### SEC-02: Complete Absence of Farmer Data Isolation
- **Severity:** `CRITICAL`
- **Priority:** `P0`
- **Affected Files:** [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py#L32-L44), [app/static/js/screens/farmer.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/screens/farmer.js#L39-L44)
- **Threat Model:** `GET /api/state` leaks every farmer's financial payouts, advances, and buyers to any unauthenticated visitor. `farmer.js` presents a public `<select>` dropdown of all farmers.
- **Recommended Solution:** Remove the public dropdown for authenticated farmers; scope `/api/farmer/*` endpoints strictly to the authenticated user's `farmer_id`, returning `403 Forbidden` if a farmer requests another farmer's lot or patti.

### SEC-03: No Role-Based Access Control (RBAC)
- **Severity:** `CRITICAL`
- **Priority:** `P0`
- **Affected Files:** [app/main.py](file:///c:/Users/Dell/Desktop/MandiLedger/app/main.py), [app/static/js/router.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/router.js)
- **Threat Model:** A weighman or farmer can directly call `/api/auction`, `/api/confirm`, `/api/command`, `/api/export.csv`, or `/api/reset`.
- **Recommended Solution:** Enforce role matrix at the API layer (`agent`/`munshi` vs `weighman` vs `farmer` vs `admin`) and mirror route guards in `router.js`.

### SEC-04: Minor XSS Hardening Gap in `esc()`
- **Severity:** `LOW`
- **Priority:** `P2`
- **Affected Files:** [app/static/js/ui.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/ui.js#L39-L43)
- **Threat Model:** `esc()` escapes `& < > "` but not single quotes (`'`). Safe for double-quoted attributes, risky if single-quoted HTML attributes are ever introduced.
- **Recommended Solution:** Add `"'": "&#39;"` to `esc()`.

---

## 4. Operational & Deployment Risks

### OPS-01: Docker Runtime Unverified & Hardening Missing
- **Severity:** `MEDIUM`
- **Priority:** `P0`
- **Affected Files:** [Dockerfile](file:///c:/Users/Dell/Desktop/MandiLedger/Dockerfile), [docker-compose.yml](file:///c:/Users/Dell/Desktop/MandiLedger/docker-compose.yml)
- **Description:** Runtime Docker build/boot is **UNVERIFIED** (audit sandbox denied `.docker/config.json` access and lacked `docker compose`). Statically, `Dockerfile` runs as `root`, lacks `HEALTHCHECK`, lacks `EXPOSE 8000`, and there is no `.dockerignore`. `docker-compose.yml` lacks `restart: unless-stopped`, `environment:`, and `healthcheck:`.
- **Mitigation:** Add `.dockerignore`, create non-root `appuser` owning `/srv` and `/data`, add `HEALTHCHECK` calling `/health`, configure `docker-compose.yml` env/healthcheck/restart, and execute live `docker compose up --build` verification in Phase D.

### OPS-02: Web Speech API Requires HTTPS Outside Localhost
- **Severity:** `MEDIUM`
- **Priority:** `P1`
- **Affected Files:** [app/static/js/voice.js](file:///c:/Users/Dell/Desktop/MandiLedger/app/static/js/voice.js)
- **Description:** Chrome's `SpeechRecognition` API is restricted to `localhost` or `https://` secure origins. Deploying on a LAN IP (e.g., `http://192.168.1.5:8000`) or public HTTP domain disables the microphone silently or triggers permission errors.
- **Mitigation:** Document HTTPS reverse-proxy setup (Caddy/Nginx with TLS) in deployment docs, ensure `voice.js` reports clear secure-context guidance when `!window.isSecureContext`, and keep typed fallback prominent.

### OPS-03: Outdated `README.md` Misleads Operators & Judges
- **Severity:** `LOW`
- **Priority:** `P1`
- **Affected Files:** [README.md](file:///c:/Users/Dell/Desktop/MandiLedger/README.md#L35-L39)
- **Description:** Claims data is in-memory and spoken numbers are not parsed—both contradicted by working code.
- **Mitigation:** Update `README.md` with accurate features, auth/demo credentials, Docker instructions, and WisprFlow hackathon context.

### OPS-04: No Database Backup Procedure
- **Severity:** `LOW`
- **Priority:** `P2`
- **Affected Files:** [docker-compose.yml](file:///c:/Users/Dell/Desktop/MandiLedger/docker-compose.yml)
- **Description:** All financial data lives in a single SQLite file on `mandi_data:/data` with no automated backup command/documentation.
- **Mitigation:** Document and provide a one-command SQLite online backup (`sqlite3 ... ".backup ..."`).

---

## 5. Financial Integrity Risks (Focused Summary)

| ID | Issue | Financial Impact | Root Cause | Fix Target |
|----|-------|------------------|------------|------------|
| **BUG-01** | Credit-limit bypass on settled lot rate change | Buyer exceeds approved credit limit unchecked | `command()` skips `_credit_issue()` when `lot.get("settlement")` is set | Re-validate credit limit on rate increase |
| **BUG-03** | Negative `farmer_net` permitted | Confusing/erroneous negative farmer payout patti | `engine.py` has no check for `advance > gross - deductions` | Flag issue or guard non-negative payout |
| **FIN-01** | Hardcoded 6% commission & ₹5/crate hamali | Wrong calculations for real mandis with different market committee rates | `SETTINGS` constant in `engine.py:5` | DB-backed `settings` table + snapshot rate used on each settlement |
| **FIN-02** | Buyer outstanding stored as `REAL` float | Potential penny drift over large transaction volumes | SQLite `REAL` + Python `float` in `buyers` | Store amounts as integer paise (`INTEGER`) or exact `TEXT` Decimal |
| **FIN-03** | `undo` overwrites current rows silently | Weakens financial auditability on settled lots | `_push_undo` replaces entire table state | Replace/augment with immutable settlement revision & reversal records |
| **BUG-02** | `assign_unmatched` loses unmatched record on undo | Discrepancy between physical weighments and digital queue | `COMMIT` between delete and `add_weight` | Single atomic transaction |

---

## 6. Risk Priority Matrix

| ID | Description | Category | Severity | Priority | Current Status |
|----|-------------|----------|----------|----------|----------------|
| **SEC-01** | No authentication or session management | Security | CRITICAL | P0 | Open |
| **SEC-02** | No farmer data isolation (public dropdown + `/api/state`) | Security / Privacy | CRITICAL | P0 | Open |
| **SEC-03** | No role-based access control (anyone can call `/api/reset`) | Security | CRITICAL | P0 | Open |
| **BUG-01** | Credit-limit bypass on settled lot rate change | Financial Bug | HIGH | P0 | Open |
| **BUG-06** | Farmer role sees edit/cancel controls on `#/lot/:id` | Security / Bug | HIGH | P0 | Open |
| **BUG-02** | `assign_unmatched` breaks undo atomicity | Data Bug | MEDIUM | P0 | Open |
| **BUG-03** | Negative `farmer_net` allowed when advance exceeds gross | Financial Bug | MEDIUM | P0 | Open |
| **TECH-01** | Global mutable cache (`S`, `BUYERS`) & SQLite locking risk | Architecture | MEDIUM | P0 | Open |
| **TECH-04** | No `/health` endpoint, config module, or logging | Operations | MEDIUM | P0 | Open |
| **OPS-01** | Docker runtime unverified; container lacks hardening | Deployment | MEDIUM | P0 | Open |
| **TECH-03** | Hardcoded farmers (3), buyers (2), crops (3) | Product | HIGH | P1 | Open |
| **FIN-01** | Hardcoded commission (6%) & hamali (₹5/crate) | Financial | HIGH | P1 | Open |
| **FIN-02** | `REAL` float used for buyer outstanding | Financial | LOW-MED | P1 | Open |
| **FIN-03** | Settled transactions lack immutable reversal trail | Financial | MEDIUM | P1 | Open |
| **TECH-02** | JSON-blob DB schema & $O(N^2)$ `undo_stack` | Architecture | MEDIUM | P1 | Open |
| **TECH-05** | Unbounded `/api/state` & missing numeric bounds validation | API / Validation | MEDIUM | P1 | Open |
| **BUG-04** | Farmer voice inquiry `#ask-hisaab` ignores transcript | UX Bug | LOW | P1 | Open |
| **BUG-05** | `lot.js` `#lot-cmd-say` unused & errors swallowed | UX Bug | LOW | P1 | Open |
| **OPS-02** | HTTPS requirement for browser mic outside localhost | Operations | MEDIUM | P1 | Open |
| **OPS-03** | `README.md` outdated / contradicts code | Docs | LOW | P1 | Open |
| **TECH-06** | `sw.js` cache-first risks stale assets | PWA | LOW | P2 | Open |
| **SEC-04** | `esc()` misses single-quote escaping | Security | LOW | P2 | Open |
| **OPS-04** | No SQLite backup script/docs | Operations | LOW | P2 | Open |
| **BUG-07** | Stray `{app/` line in `.gitignore` | Hygiene | TRIVIAL | P2 | Open |
