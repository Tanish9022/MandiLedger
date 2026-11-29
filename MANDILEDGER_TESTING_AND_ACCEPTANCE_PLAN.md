# MandiLedger — Testing and Acceptance Plan

**Date:** 2026-11-29 | **Scope:** Current test baseline + comprehensive Phase C verification plan

---

## 1. Current Test Suite Analysis

Both test suites were executed directly against the unmodified codebase on 2026-11-29:

### 1.1 Python Suite (`python -m unittest discover -s tests -v`)
- **Result:** **16/16 passed in 1.034s** ([tests/test_ledger.py](file:///c:/Users/Dell/Desktop/MandiLedger/tests/test_ledger.py))
  - `EngineTests` (1 test): Verifies `settle(42, 340, 18, 5000)` produces `(14280.0, 856.8, 90.0, 8333.2)`.
  - `ParserTests` (5 tests): Auction field extraction, Devanagari digits (`१४`, `१८`, `३४०`), missing `rate` detection, 12 `words_to_digits` subtests (English, Romanized, Devanagari, lakhs), and `norm()` spoken-number normalization.
  - `LedgerTests` (9 tests): Happy-path settlement, unmatched weight queuing, ambiguous farmer review & confirmation, credit-limit blocking & approval, `< 0.80` confidence repeat, rate change recalculation, lot cancellation buyer-outstanding reversal, undo reversal, and SQLite reload persistence + CSV export.
  - `SpeechTests` (1 test): Missing `STT_API_KEY` returns browser fallback status.

### 1.2 Node.js Suite (`node --test tests/test_queue.mjs`)
- **Result:** **3/3 passed in 99.724ms** ([tests/test_queue.mjs](file:///c:/Users/Dell/Desktop/MandiLedger/tests/test_queue.mjs))
  - FIFO enqueue/order/dequeue, retry error/status transitions, and `saveQueue`/`loadQueue` storage round-trip.

### 1.3 Verified Coverage Gaps
- Zero FastAPI HTTP integration tests (`TestClient` is not used anywhere).
- Zero authentication, session, RBAC, or farmer isolation tests.
- Zero negative/boundary validation tests (`rate <= 0`, `weight <= 0`, `advance > net`).
- Zero regression test for settled-lot `rate_change` credit-limit bypass (`BUG-01`).
- Zero regression test for `assign_unmatched` followed by `undo` (`BUG-02`).
- Zero CRUD tests for farmers, buyers, crops, payments, disputes, or settings.
- Zero concurrency / multi-request SQLite tests.
- Zero frontend routing/DOM/auth-guard tests.
- Zero Docker build, `/health`, and volume-restart persistence tests.

---

## 2. Testing Strategy Overview

During **Phase C (Integrated Testing and Bug Fixing)**, verification will execute in five layered rings:
1. **Unit Layer:** Pure domain logic (`engine.py`, `parser.py`, `auth_service.py`, `queue.js`) without HTTP overhead.
2. **Database & Migration Layer:** SQLite schema creation, migrations from clean DB, foreign keys, WAL concurrency, decimal/paise precision.
3. **API Integration Layer:** FastAPI `TestClient` exercising all endpoints, status codes, Pydantic bounds, auth cookies/headers, RBAC, and error payloads.
4. **End-to-End Workflow Layer:** Multi-step mandi business scenarios (voice transcript → auction → weighment → review → settlement → buyer payment → farmer patti → dispute → reversal).
5. **Runtime & Docker Deployment Layer:** `docker compose up --build`, `/health` check, static asset serving, browser UI smoke check, and container restart persistence.

---

## 3. Unit Test Plan

- **`engine.py` (`tests/test_engine.py`):**
  - Default and custom rate configurations (`commission_pct`, `hamali_per_crate`, `mandi_cess_pct` if configured).
  - Decimal `ROUND_HALF_UP` boundary tests (e.g., `0.005` rounding).
  - Zero advance, exact-break-even advance, and `advance > (gross - deductions)` guard (`BUG-03`).
  - Rejection of `rate <= 0`, `weight <= 0`, `crates < 0`, `advance < 0`.
- **`parser.py` (`tests/test_parser.py`):**
  - Dynamic farmer, buyer, and crop dictionaries passed from DB.
  - Marathi/Hindi/English mixed phrases, Devanagari numerals, fuzzy/transliterated aliases.
  - Weight correction command parsing (`"lot 14 weight 350 kilo"`, `"लॉट १४ वजन ३५० किलो"`).
  - Farmer voice inquiry intent parsing (`"माझा हिशोब"`, `"lot 14 status"`).
- **`auth_service.py` (`tests/test_auth.py`):**
  - Password/PIN hashing (PBKDF2-HMAC-SHA256) and constant-time verification.
  - Token/session creation, signature tampering rejection, and expiry rejection.

---

## 4. API Integration Test Plan

Using `fastapi.testclient.TestClient` (requires `httpx` in dev/test requirements) against an isolated temp SQLite DB:
- `GET /health` → `200 OK` with `{"status": "ok", "db": "ok"}`.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- `POST /api/auction`, `POST /api/weight`, `POST /api/command`, `POST /api/confirm`, `POST /api/assign` — valid payloads, missing fields (`repeat`), low confidence (`< 0.80`), invalid numeric bounds (`422` or `400`).
- `GET/POST/PATCH /api/farmers`, `/api/buyers`, `/api/buyers/{id}/payments`, `/api/crops`, `/api/settings`.
- `GET/POST/PATCH /api/disputes` (farmer submits dispute, agent resolves dispute).
- `GET /api/farmer/dashboard`, `/api/farmer/lots`, `/api/farmer/lots/{id}`, `/api/farmer/history`.
- `GET /api/export.csv` with optional date range filter.
- `POST /api/reset` (restricted to `admin`/`agent` with valid auth, or explicitly gated demo mode).

---

## 5. Database Test Plan

- **Clean Migration Test:** Initialize empty DB from scratch; verify all normalized tables, indexes, and constraints exist.
- **Seed Idempotency Test:** Run `init_db()` twice; verify default admin/agent/demo users, buyers, farmers, crops, and settings are not duplicated.
- **WAL & Concurrency Test:** Spawn 8 threads concurrently submitting auctions, weights, and `GET /health` / `GET /api/lots` requests; assert zero `database is locked` failures and consistent buyer `outstanding` totals.
- **Restart Persistence Test:** Write lots, settlements, buyer payments, and settings; close connections and re-initialize app; assert identical state and exact balances.

---

## 6. Accounting Correctness Tests

| Test Case | Inputs | Expected Outputs / Invariant |
|-----------|--------|------------------------------|
| **AC-01 Standard Settlement** | `rate=42, weight=340, crates=18, advance=5000`, `comm=6%, hamali=5` | `gross=14280.00, comm=856.80, hamali=90.00, net=8333.20, buyer_bill=14280.00` |
| **AC-02 Custom Rates** | `rate=50, weight=200, crates=10, advance=0`, `comm=4.5%, hamali=8` | `gross=10000.00, comm=450.00, hamali=80.00, net=9470.00` |
| **AC-03 Rate Change Preserves Historical Settings** | Settle lot at `comm=6%`; change global setting to `comm=8%`; inspect prior lot | Prior settled lot remains at `6%`; new lots use `8%` |
| **AC-04 Half-Up Rounding** | `rate=33.33, weight=15.5, crates=3, advance=0` | `gross=516.62` (`516.615 -> 516.62`), `comm=31.00`, `hamali=15.00`, `net=470.62` |
| **AC-05 Negative Net Guard** | `rate=10, weight=100, crates=5, advance=5000` | Blocked / flagged `advance_exceeds_net`; never produces silent `-4085.00` patti |
| **AC-06 Buyer Outstanding Conservation** | Settle 2 lots (`14280 + 6000`), record payment `10000`, cancel 1 lot (`6000`) | Buyer outstanding equals exact `14280 - 10000 = 4280.00` with zero float drift |
| **AC-07 Credit-Limit Enforcement on Rate Increase** | Buyer limit `15000`, outstanding `12000`, lot settled at `2000`; increase rate to push bill to `10000` | Blocked / flagged `credit_limit` (`needs_review`) until approved |
| **AC-08 Immutable Audit & Reversal Trail** | Settle lot → rate change → cancel | `settlement_revisions` / `audit_log` records initial, reversal/adjustment, and actor ID |

---

## 7. Security and Authorization Tests

| Test Case | Actor | Target | Expected Outcome |
|-----------|-------|--------|------------------|
| **SEC-T01** | Unauthenticated | `GET /api/lots`, `POST /api/auction`, `POST /api/reset`, `GET /api/export.csv` | `401 Unauthorized` |
| **SEC-T02** | Farmer A | `GET /api/farmer/lots` | Returns ONLY Farmer A's lots; zero records from Farmer B |
| **SEC-T03** | Farmer A | `GET /api/farmer/lots/{farmer_b_lot_id}` | `403 Forbidden` or `404` |
| **SEC-T04** | Farmer A | `POST /api/auction`, `POST /api/command`, `POST /api/confirm`, `POST /api/reset` | `403 Forbidden` |
| **SEC-T05** | Weighman | `POST /api/weight` | `200 OK` |
| **SEC-T06** | Weighman | `POST /api/auction`, `POST /api/command` (rate edit), `PUT /api/settings`, `POST /api/reset` | `403 Forbidden` |
| **SEC-T07** | Agent / Munshi | Auction, confirm, assign, buyer/farmer CRUD, rate edit | `200 OK` |
| **SEC-T08** | Invalid / tampered JWT or cookie | Any protected route | `401 Unauthorized` |

---

## 8. Voice, Parser, and Frontend Tests

- **Voice & Parser Tests (`tests/test_parser.py`):**
  - Verify newly DB-registered farmers, buyers, and crops (including Devanagari aliases) parse accurately.
  - Verify spoken Marathi/Hindi/English numbers across lots, rates, weights, crates, and advances.
  - Verify farmer voice inquiry (`"माझा हिशोब"`, `"लॉट १४"`) returns structured localized answers.
- **Frontend JS Unit Tests (`node --test`):**
  - Existing `tests/test_queue.mjs` (FIFO, retry, persistence) continues passing.
  - Add `tests/test_frontend_logic.mjs` covering `esc()` (including `'`), router role-guard helpers, and farmer voice query formatter.
- **Browser / Headless Smoke Verification:**
  - Verify all routes render without console errors, login redirects work, farmer `#/farmer` shows no public dropdown, and `#/lot/:id` hides edit/cancel controls from farmers.

---

## 9. Regression Test Suite (For Every Confirmed Bug)

1. `test_rate_change_cannot_bypass_credit_limit` (`BUG-01`)
2. `test_assign_unmatched_and_undo_restores_unmatched_atomically` (`BUG-02`)
3. `test_advance_exceeding_net_does_not_create_negative_payout` (`BUG-03`)
4. `test_farmer_voice_inquiry_parses_lot_and_language` (`BUG-04`)
5. `test_farmer_cannot_access_other_farmer_or_mutate_lot` (`BUG-06`, `SEC-02`)

---

## 10. Docker and Deployment Tests

1. **Clean Build:** `docker compose build --no-cache` exits `0`.
2. **Zero-Key Startup:** `docker compose up -d` starts cleanly without `STT_API_KEY` or paid API keys.
3. **Health Check:** Container reaches `healthy` status (`GET http://localhost:8000/health` returns `200 OK`).
4. **Static Asset Serving:** `GET http://localhost:8000/` returns HTML, `/styles.css` and `/js/app.js` return `200`.
5. **Volume Persistence Across Restart:** Create auction + weigh + settle via API → `docker compose down && docker compose up -d` → verify lot and settlement remain intact.
6. **Non-Root Container Check:** `docker compose exec mandiledger id` confirms non-root user.

---

## 11. Final Acceptance Criteria & Proof Evidence

| ID | Acceptance Criterion | Proof Evidence |
|----|----------------------|----------------|
| **AC-F1** | All unit, API, DB, accounting, security, and regression Python tests pass | `python -m unittest discover -s tests -v` (or `pytest -v`) outputs 0 failures, 0 errors |
| **AC-F2** | All JS queue & frontend logic tests pass | `node --test tests/*.mjs` outputs 0 failures |
| **AC-F3** | Zero unauthenticated access to financial or farmer data | Passing `SEC-T01`–`SEC-T08` integration tests |
| **AC-F4** | Deterministic Decimal settlement with configurable rates and credit-limit integrity | Passing `AC-01`–`AC-08` tests |
| **AC-F5** | Complete multi-screen UI (all 18 target screens accessible and role-scoped) | Headless/live browser verification across Agent, Weighman, and Farmer sessions |
| **AC-F6** | Full WisprFlow hackathon demo script runs end-to-end without errors | Live demo walkthrough verified end-to-end |
| **AC-F7** | Docker image builds and passes health + restart persistence checks | Live `docker compose up --build` and persistence test command output |

---

## 12. Hackathon Demo Verification Checklist

- [ ] App boots in < 5 seconds with zero paid API keys.
- [ ] Pre-seeded realistic Maharashtra mandi demo data (farmers, buyers, crops, configurable rates) resets cleanly for demo practice.
- [ ] Agent logs in, speaks/submits Auction Bid (`Lot 14`), resolves ambiguous farmer (`Lot 5, Ramesh`), and triggers buyer credit-limit review (`Lot 7, Patil Fruits`).
- [ ] Weighman logs in, records Weight (`Lot 14` → auto-settles; `Lot 99` → unmatched queue), and Agent assigns `Lot 99`.
- [ ] Agent records buyer payment, views printable Patti & Bill, exports CSV.
- [ ] Farmer logs in with own credentials, sees ONLY own lots, triggers Marathi/Hindi voice inquiry (`"माझा हिशोब"`), prints patti, and submits a dispute.
- [ ] Offline test: disconnect network, enter typed bid, reconnect, verify automatic FIFO sync.
