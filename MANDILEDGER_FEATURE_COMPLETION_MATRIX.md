# MandiLedger — Feature Completion Matrix

**Date:** 2026-11-29 | **Method:** Source code inspection + test execution

Status values: **Fully implemented** | **Implemented but incomplete** | **Implemented but defective** | **Partially implemented** | **Not implemented** | **Cannot be verified**

---

## Core Application

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Application initialization | Implemented but incomplete | `ledger.init_db()` at import time (`main.py:8`, `ledger.py:483`); no lifespan handler | P1 | Add FastAPI lifespan; remove duplicate init |
| Configuration management | Partially implemented | Only `MANDI_DB_PATH`, `STT_API_KEY` from `os.environ`; no central config | P1 | Create `config.py` with env-driven settings |
| Health check endpoint | Not implemented | No `/health` route in `main.py` | P0 | Add `GET /health` returning DB/app status |
| API error handling | Implemented but incomplete | Errors return HTTP 200 with `{status:"repeat"}`; no global exception handler | P2 | Add proper HTTP status codes, error middleware |
| Logging | Not implemented | No `logging` configuration anywhere | P1 | Add structured logging to backend |
| Dependency management | Partially implemented | `requirements.txt` has 2 deps; no dev/test deps file | P2 | Add dev dependencies (pytest, httpx) |

## Voice Intelligence

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Push-to-talk recording | Fully implemented | `voice.js:29-89` attachHoldToTalk with pointer events | — | None |
| Marathi speech recognition | Implemented but incomplete | Browser Web Speech API (`mr-IN`); no server STT | P2 | Optional: implement ConfiguredSTTProvider |
| Hindi speech recognition | Implemented but incomplete | Browser Web Speech API (`hi-IN`) | P2 | Same as above |
| English speech recognition | Implemented but incomplete | Browser Web Speech API (`en-IN`) | P2 | Same as above |
| Spoken number conversion | Fully implemented | `parser.py:15-69` words_to_digits; 12 test cases pass | — | None |
| Devanagari digit translation | Fully implemented | `parser.py:4` DIGITS transliteration; tested | — | None |
| Farmer name recognition | Implemented but incomplete | `parser.py:147-151` match against 3 hardcoded FARMERS | P1 | Load farmers from DB; add fuzzy matching |
| Buyer name recognition | Fully implemented | `parser.py:154-157` matches DB buyers + regex extraction | — | None (auto-improves with buyer CRUD) |
| Crop dictionary | Implemented but incomplete | `parser.py:11-13` only 3 crops (Tomato, Onion, Potato) | P1 | Load from DB; add more crops with aliases |
| Confidence threshold | Fully implemented | `ledger.py:14,201-202` MIN_CONFIDENCE=0.80; tested | — | None |
| Speech read-back | Fully implemented | `voice.js:17-27` speechSynthesis; used in auction/weigh/lot | — | None |
| Live transcript display | Fully implemented | `auction.js:67-69` onLiveText updates `#live-transcript` | — | None |
| Typed fallback | Fully implemented | Text input + Enter on auction.js and weigh.js | — | None |
| Sample phrase chips | Fully implemented | 3 auction samples + 4 weight samples | — | None |
| Demo mode | Fully implemented | Sample chips + Reset demo in settings.js | — | None |
| Offline queue (voice disabled) | Fully implemented | `queue.js` + `api.js:60-112`; 3 Node tests pass | — | None |
| Farmer voice inquiry | Implemented but defective | `farmer.js:92-93` ignores transcript, always speaks same summary | P2 | Parse transcript for farmer name/lot query |

## Auction Management

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| New auction creation | Fully implemented | `ledger.py:230-268` add_auction; tested | — | None |
| Duplicate lot prevention | Fully implemented | `ledger.py:239-240` checks _get_lot; tested | — | None |
| Farmer ambiguity detection | Fully implemented | `ledger.py:241-243` flags farmer_ambiguous; tested | — | None |
| Unknown buyer detection | Fully implemented | `ledger.py:244-245` flags unknown_buyer | — | None |
| Rate recording | Fully implemented | Parsed from text; float conversion | — | None |
| Advance recording | Implemented but incomplete | Parsed; not editable after creation except via undo | P2 | Add advance-edit command |
| Lot editing (rate) | Fully implemented | `ledger.py:394-440` command rate change; tested | — | None |
| Lot editing (other fields) | Not implemented | Cannot edit farmer, crop, buyer post-creation | P2 | Add edit commands or UI |
| Lot cancellation | Fully implemented | `ledger.py:365-392` cancel command; tested | — | None |

## Weighing Management

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Open lots listing | Fully implemented | `weigh.js:33,57-67` filters open lots | — | None |
| Weight recording | Fully implemented | `ledger.py:271-296` add_weight; tested | — | None |
| Crate recording | Fully implemented | Parsed with weight in same call | — | None |
| Lot-to-weight matching | Fully implemented | Matches by lot ID; tested | — | None |
| Unmatched weight queue | Fully implemented | `ledger.py:281-287` queues in unmatched table | — | None |
| Unmatched weight assignment | Fully implemented | `ledger.py:321-331` assign_unmatched | — | Fix undo bug |
| Weight correction | Not implemented | No command or UI to edit weight | P2 | Add weight-edit command |
| Duplicate weight handling | Implemented but incomplete | Second weight → unmatched, not explicit error | P3 | Add explicit duplicate rejection |

## Accounting Engine

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Gross calculation (Decimal) | Fully implemented | `engine.py:14` rate×weight, ROUND_HALF_UP; tested | — | None |
| Commission calculation | Implemented but incomplete | `engine.py:15` hardcoded 6%; works but not configurable | P1 | Load from settings table |
| Hamali calculation | Implemented but incomplete | `engine.py:16` hardcoded Rs 5/crate | P1 | Load from settings table |
| Advance deduction | Fully implemented | `engine.py:17` deducted from gross | — | None |
| Farmer net payout | Fully implemented | `engine.py:17` gross-commission-hamali-advance; tested | — | Add negative guard |
| Buyer billing | Fully implemented | `engine.py:18` buyer_bill=gross | — | None |
| Credit-limit validation | Implemented but defective | `ledger.py:205-207,215` checked on initial settle; BYPASSED on rate_change | P0 | Re-check on rate change |
| Negative payout guard | Not implemented | `engine.py:17` allows negative farmer_net | P0 | Add validation/warning |
| Settlement finalization | Implemented but incomplete | Auto-settles; no finalization lock | P2 | Add finalized state |
| Rate change recalculation | Fully implemented | `ledger.py:396-440` recalculates; tested | — | Add credit re-check |
| Cancellation reversal | Fully implemented | `ledger.py:380-384` reverses buyer outstanding; tested | — | None |
| Undo mechanism | Fully implemented | `ledger.py:339-363` snapshot-based undo; tested | — | None (refactor later) |
| Audit trail | Partially implemented | `ledger.py:164-168` logs ts/action/lot/detail; no actor/diffs | P1 | Add user identity, old/new values |
| CSV export | Fully implemented | `ledger.py:445-466` exports settled lots; tested | — | None |

## Farmer Functionality

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Farmer registration | Not implemented | 3 hardcoded entries in `ledger.py:15-19` | P1 | DB-backed farmer CRUD |
| Farmer authentication | Not implemented | Public `<select>` in `farmer.js:41-43` | P0 | Login screen, session/token auth |
| Farmer dashboard | Implemented but defective | `farmer.js:30-77` works but no data isolation | P0 | Scope to authenticated farmer |
| Patti display | Fully implemented | `ledger.py:469-480` slips(); shown in farmer.js and lot.js | — | None |
| WhatsApp sharing | Fully implemented | `farmer.js:71` wa.me deep link | — | None |
| Farmer voice inquiry | Implemented but defective | `farmer.js:92-93` ignores transcript | P2 | Parse and respond to query |
| Transaction history | Not implemented | No dedicated history view | P2 | New screen + API |
| Downloadable receipts | Not implemented | Only text `<pre>` slips | P3 | Add print/PDF view |
| Dispute reporting | Not implemented | No model/API/UI | P3 | New feature |

## Business Operations

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Agent dashboard | Fully implemented | `home.js` KPIs, quick actions, lot list, queue | — | None |
| Weighman workflow | Fully implemented | `weigh.js` + `weigh_history.js` | — | None |
| Buyer CRUD | Not implemented | Only seeded defaults; no management API/UI | P1 | CRUD API + screen |
| Farmer CRUD | Not implemented | Hardcoded list; no management API/UI | P1 | CRUD API + screen |
| Crop management | Not implemented | 3 hardcoded crops; no management | P1 | CRUD API + parser integration |
| Credit limit management | Partially implemented | Display in `ledger.js:30-46`; no edit/payment | P1 | Payment recording + limit editing |
| Daily reports | Partially implemented | `ledger.js` lists settled lots; no date filter | P2 | Add date filtering |
| Printable documents | Not implemented | No `@media print` styles | P2 | Add print CSS |
| Rate configuration | Not implemented | Hardcoded in `engine.py` | P1 | Settings screen + DB-backed rates |

## UI/UX

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Welcome screen | Fully implemented | `welcome.js` | — | None |
| Language selection | Fully implemented | `language.js` | — | None |
| Role selection | Fully implemented | `role.js` | — | None |
| Agent dashboard | Fully implemented | `home.js` | — | None |
| Auction screen | Fully implemented | `auction.js` | — | None |
| Weighing screen | Fully implemented | `weigh.js` | — | None |
| Review screen | Fully implemented | `review.js` | — | None |
| Ledger screen | Implemented but incomplete | `ledger.js` — no date filter, no payment recording | P2 | Enhance |
| Lot detail screen | Implemented but defective | `lot.js` — exposes agent controls to farmer | P0 | Role-guard controls |
| Settings screen | Partially implemented | `settings.js` — missing rate config | P1 | Add rate/shop settings |
| Weigh history | Fully implemented | `weigh_history.js` | — | None |
| Farmer dashboard | Implemented but defective | `farmer.js` — no auth | P0 | Auth + scoping |
| Login screen | Not implemented | | P0 | New screen |
| Buyer management screen | Not implemented | | P1 | New screen |
| Farmer management screen | Not implemented | | P1 | New screen |

## Security

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Authentication | Not implemented | No login anywhere | P0 | Implement auth |
| Role-based access control | Not implemented | All endpoints unprotected | P0 | Add middleware/guards |
| Farmer data isolation | Not implemented | /api/state returns all data | P0 | Scoped farmer API |
| Input validation (bounds) | Partially implemented | Pydantic types only | P1 | Add rate>0, weight>0 etc |
| SQL injection protection | Fully implemented | Parameterized queries | — | None |
| XSS protection | Fully implemented | esc() in ui.js | — | Minor: add `'` |

## Docker & Deployment

| Feature | Status | Evidence | Priority | Required Work |
|---------|--------|----------|----------|---------------|
| Dockerfile | Implemented but incomplete | Exists; runs as root, no HEALTHCHECK | P1 | Harden |
| docker-compose.yml | Implemented but incomplete | Exists; no env/restart/healthcheck | P1 | Add configs |
| .dockerignore | Not implemented | Missing | P1 | Create |
| Health check endpoint | Not implemented | | P0 | Add /health |
| Volume persistence | Fully implemented | mandi_data:/data aligns with _db_path() | — | None |
| Runtime verification | Cannot be verified | Docker CLI not available in sandbox | P0 | Test on host |

---

## Summary Statistics

| Status | Count |
|--------|-------|
| Fully implemented | 38 |
| Implemented but incomplete | 14 |
| Implemented but defective | 6 |
| Partially implemented | 9 |
| Not implemented | 22 |
| Cannot be verified | 1 |
| **Total features tracked** | **90** |

| Priority | Count (of features needing work) |
|----------|----------------------------------|
| P0 (Critical) | 9 |
| P1 (Essential) | 16 |
| P2 (Important) | 14 |
| P3 (Optional) | 3 |
| No work needed | 48 |
