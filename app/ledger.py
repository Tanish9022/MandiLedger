"""SQLite-backed ledger: lots, buyers, unmatched weights, voice corrections, and audit trail."""
import csv
import io
import json
import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from .engine import settle
from .parser import LOT, RATE, _find, norm, parse_auction, parse_weight

MIN_CONFIDENCE = 0.80
FARMERS = [
    {"name": "Ramesh Baramati", "village": "Baramati"},
    {"name": "Ramesh Indapur", "village": "Indapur"},
    {"name": "Sunita Pawar", "village": "Saswad"},
]
DEFAULT_BUYERS = {
    "Suresh Traders": {"limit": 50000.0, "outstanding": 0.0},
    "Patil Fruits": {"limit": 15000.0, "outstanding": 12000.0},
}

BUYERS = {}
S = {"lots": {}, "unmatched": [], "audit": []}
_RESOLVED_DB_PATH = None


def _db_path():
    global _RESOLVED_DB_PATH
    env_path = os.environ.get("MANDI_DB_PATH")
    if env_path:
        os.makedirs(os.path.dirname(env_path) or ".", exist_ok=True)
        return env_path
    if _RESOLVED_DB_PATH:
        return _RESOLVED_DB_PATH
    preferred = "/data/mandi.db"
    try:
        os.makedirs(os.path.dirname(preferred), exist_ok=True)
        _RESOLVED_DB_PATH = preferred
    except OSError:
        fallback = os.path.join(os.getcwd(), "data", "mandi.db")
        os.makedirs(os.path.dirname(fallback), exist_ok=True)
        _RESOLVED_DB_PATH = fallback
    return _RESOLVED_DB_PATH


@contextmanager
def _conn():
    c = sqlite3.connect(_db_path())
    c.row_factory = sqlite3.Row
    try:
        yield c
    finally:
        c.close()


def _ensure_tables(c):
    c.executescript(
        """
        CREATE TABLE IF NOT EXISTS lots (
            lot TEXT PRIMARY KEY,
            data TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS buyers (
            name TEXT PRIMARY KEY,
            limit_amt REAL NOT NULL,
            outstanding REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS unmatched (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data TEXT NOT NULL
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
            snapshot TEXT NOT NULL
        );
        """
    )


def _sync_cache(c=None):
    if c is None:
        with _conn() as conn:
            _ensure_tables(conn)
            _sync_cache(conn)
        return
    lots = {row["lot"]: json.loads(row["data"]) for row in c.execute("SELECT lot, data FROM lots")}
    buyers = {
        row["name"]: {"limit": row["limit_amt"], "outstanding": row["outstanding"]}
        for row in c.execute("SELECT name, limit_amt, outstanding FROM buyers")
    }
    unmatched = [
        json.loads(row["data"])
        for row in c.execute("SELECT data FROM unmatched ORDER BY id ASC")
    ]
    audit = [
        {"id": row["id"], "ts": row["ts"], "action": row["action"], "lot": row["lot"], "detail": row["detail"]}
        for row in c.execute("SELECT id, ts, action, lot, detail FROM audit ORDER BY id DESC")
    ]
    S["lots"].clear()
    S["lots"].update(lots)
    S["unmatched"][:] = unmatched
    S["audit"][:] = audit
    BUYERS.clear()
    BUYERS.update(buyers)


def init_db():
    with _conn() as c:
        _ensure_tables(c)
        count = c.execute("SELECT COUNT(*) FROM buyers").fetchone()[0]
        if count == 0:
            for name, info in DEFAULT_BUYERS.items():
                c.execute(
                    "INSERT INTO buyers (name, limit_amt, outstanding) VALUES (?, ?, ?)",
                    (name, info["limit"], info["outstanding"]),
                )
        c.commit()
        _sync_cache(c)


def reset():
    with _conn() as c:
        _ensure_tables(c)
        c.execute("DELETE FROM lots")
        c.execute("DELETE FROM unmatched")
        c.execute("DELETE FROM buyers")
        c.execute("DELETE FROM audit")
        c.execute("DELETE FROM undo_stack")
        for name, info in DEFAULT_BUYERS.items():
            c.execute(
                "INSERT INTO buyers (name, limit_amt, outstanding) VALUES (?, ?, ?)",
                (name, info["limit"], info["outstanding"]),
            )
        c.commit()
        _sync_cache(c)


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


def _push_undo(c, detail):
    lots = {row["lot"]: json.loads(row["data"]) for row in c.execute("SELECT lot, data FROM lots")}
    buyers = {
        row["name"]: {"limit": row["limit_amt"], "outstanding": row["outstanding"]}
        for row in c.execute("SELECT name, limit_amt, outstanding FROM buyers")
    }
    unmatched = [json.loads(row["data"]) for row in c.execute("SELECT data FROM unmatched ORDER BY id ASC")]
    snap = json.dumps({"lots": lots, "buyers": buyers, "unmatched": unmatched})
    c.execute("INSERT INTO undo_stack (detail, snapshot) VALUES (?, ?)", (detail, snap))


def _record_audit(c, action, lot_id, detail):
    c.execute(
        "INSERT INTO audit (ts, action, lot, detail) VALUES (?, ?, ?, ?)",
        (_now_iso(), action, lot_id, detail),
    )


def _save_lot(c, lot):
    c.execute(
        "INSERT OR REPLACE INTO lots (lot, data) VALUES (?, ?)",
        (lot["lot"], json.dumps(lot)),
    )


def _save_buyer(c, name, info):
    c.execute(
        "INSERT OR REPLACE INTO buyers (name, limit_amt, outstanding) VALUES (?, ?, ?)",
        (name, info["limit"], info["outstanding"]),
    )


def _get_lot(c, lot_id):
    row = c.execute("SELECT data FROM lots WHERE lot = ?", (lot_id,)).fetchone()
    return json.loads(row["data"]) if row else None


def _get_buyer(c, name):
    row = c.execute("SELECT limit_amt, outstanding FROM buyers WHERE name = ?", (name,)).fetchone()
    if row:
        return {"limit": row["limit_amt"], "outstanding": row["outstanding"]}
    return {"limit": 0.0, "outstanding": 0.0}


def repeat(msg):
    return {"status": "repeat", "say": msg}


def _unclear(conf):
    return None if conf >= MIN_CONFIDENCE else repeat("Speech was unclear. Please say it again.")


def _credit_issue(c, lot):
    b = _get_buyer(c, lot["buyer"])
    return b["outstanding"] + lot["rate"] * lot["weight"] > b["limit"]


def _refresh(c, lot):
    if lot.get("cancelled"):
        lot["status"] = "cancelled"
        return
    if lot["weight"] and not lot["issues"] and not lot["settlement"]:
        preview = settle(lot["rate"], lot["weight"], lot["crates"], lot["advance"])
        if not lot["approved"]:
            if _credit_issue(c, lot):
                lot["issues"].append("credit_limit")
            if preview["farmer_net"] < 0:
                lot["issues"].append("negative_payout")
        if not lot["issues"]:
            lot["settlement"] = preview
            b = _get_buyer(c, lot["buyer"])
            b["outstanding"] += lot["settlement"]["buyer_bill"]
            _save_buyer(c, lot["buyer"], b)
    lot["status"] = (
        "settled" if lot["settlement"]
        else "needs_review" if lot["issues"]
        else "matched" if lot["weight"]
        else "awaiting_weight"
    )


def add_auction(text, conf=1.0):
    if (r := _unclear(conf)):
        return r
    with _conn() as c:
        _ensure_tables(c)
        buyer_names = [row["name"] for row in c.execute("SELECT name FROM buyers")]
        p = parse_auction(text, FARMERS, buyer_names)
        if p["missing"]:
            return repeat("Missing: " + ", ".join(p["missing"]) + ". Please repeat.")
        if p["rate"] <= 0 or p["advance"] < 0:
            return repeat("Rate must be positive and advance cannot be negative.")
        if _get_lot(c, p["lot"]):
            return repeat(f"Lot {p['lot']} already exists.")
        cand, issues = p["farmer_candidates"], []
        if len(cand) > 1:
            issues.append("farmer_ambiguous")
        if not p["buyer_known"]:
            issues.append("unknown_buyer")
        lot = {
            "lot": p["lot"],
            "farmer": cand[0]["name"] if len(cand) == 1 else None,
            "candidates": cand if len(cand) > 1 else [],
            "crop": p["crop"],
            "rate": p["rate"],
            "buyer": p["buyer"],
            "advance": p["advance"],
            "weight": None,
            "crates": None,
            "issues": issues,
            "approved": False,
            "settlement": None,
            "cancelled": False,
        }
        detail = f"Added auction lot {lot['lot']} ({lot['crop']}, rate {lot['rate']:g})"
        _push_undo(c, detail)
        _refresh(c, lot)
        _save_lot(c, lot)
        _record_audit(c, "auction", lot["lot"], detail)
        c.commit()
        _sync_cache(c)
        return {"status": lot["status"], "lot": lot, "say": f"Lot {lot['lot']}, {lot['crop']}, rate {lot['rate']:g}. Correct?"}


def add_weight(text, conf=1.0):
    if (r := _unclear(conf)):
        return r
    p = parse_weight(text)
    if p["missing"]:
        return repeat("Missing: " + ", ".join(p["missing"]) + ". Please repeat.")
    if p["weight"] <= 0 or p["crates"] <= 0:
        return repeat("Weight and crates must be positive.")
    with _conn() as c:
        _ensure_tables(c)
        lot = _get_lot(c, p["lot"])
        if not lot or lot["weight"] or lot.get("cancelled"):
            detail = f"Queued unmatched weight for lot {p['lot']}"
            _push_undo(c, detail)
            c.execute("INSERT INTO unmatched (data) VALUES (?)", (json.dumps({"text": text, "parsed": p}),))
            _record_audit(c, "unmatched_weight", p["lot"], detail)
            c.commit()
            _sync_cache(c)
            return {"status": "unmatched", "say": f"No open lot {p['lot']}. Saved in Unmatched Weights."}
        detail = f"Recorded weight {p['weight']:g} kg ({p['crates']} crates) for lot {lot['lot']}"
        _push_undo(c, detail)
        lot["weight"], lot["crates"] = p["weight"], p["crates"]
        _refresh(c, lot)
        _save_lot(c, lot)
        _record_audit(c, "weight", lot["lot"], detail)
        c.commit()
        _sync_cache(c)
        return {"status": lot["status"], "lot": lot, "say": f"Lot {lot['lot']}, {p['crates']} crates, {p['weight']:g} kilo."}


def confirm(lot_id, farmer=None, approve=False):
    with _conn() as c:
        _ensure_tables(c)
        lot = _get_lot(c, lot_id)
        if not lot:
            return repeat(f"Lot {lot_id} not found.")
        detail = f"Confirmed lot {lot_id}"
        _push_undo(c, detail)
        if farmer:
            lot["farmer"], lot["candidates"] = farmer, []
            lot["issues"] = [i for i in lot["issues"] if i != "farmer_ambiguous"]
        if approve:
            lot["approved"] = True
            lot["issues"] = [i for i in lot["issues"] if i not in ("unknown_buyer", "credit_limit", "negative_payout")]
        _refresh(c, lot)
        _save_lot(c, lot)
        _record_audit(c, "confirm", lot_id, detail)
        c.commit()
        _sync_cache(c)
        return lot


def assign_unmatched(index, lot_id):
    with _conn() as c:
        _ensure_tables(c)
        rows = c.execute("SELECT id, data FROM unmatched ORDER BY id ASC").fetchall()
        if index < 0 or index >= len(rows):
            return repeat("Unmatched weight entry not found.")
        row = rows[index]
        p = json.loads(row["data"])["parsed"]
        lot = _get_lot(c, lot_id)
        if not lot or lot["weight"] or lot.get("cancelled"):
            return repeat(f"Lot {lot_id} is not open for weight assignment.")
        detail = f"Assigned unmatched weight {p['weight']:g} kg ({p['crates']} crates) to lot {lot['lot']}"
        _push_undo(c, detail)
        c.execute("DELETE FROM unmatched WHERE id = ?", (row["id"],))
        lot["weight"], lot["crates"] = p["weight"], p["crates"]
        _refresh(c, lot)
        _save_lot(c, lot)
        _record_audit(c, "weight", lot["lot"], detail)
        c.commit()
        _sync_cache(c)
        return {"status": lot["status"], "lot": lot, "say": f"Lot {lot['lot']}, {p['crates']} crates, {p['weight']:g} kilo."}


def command(text, conf=1.0):
    if (r := _unclear(conf)):
        return r
    t = norm(text)

    if re.search(r"\bundo\b", t) or "मागे" in t or "वापस" in t:
        with _conn() as c:
            _ensure_tables(c)
            row = c.execute("SELECT id, detail, snapshot FROM undo_stack ORDER BY id DESC LIMIT 1").fetchone()
            if not row:
                return repeat("Nothing to undo.")
            snap = json.loads(row["snapshot"])
            c.execute("DELETE FROM undo_stack WHERE id = ?", (row["id"],))
            c.execute("DELETE FROM lots")
            c.execute("DELETE FROM buyers")
            c.execute("DELETE FROM unmatched")
            for lot_id, lot_data in snap["lots"].items():
                c.execute("INSERT INTO lots (lot, data) VALUES (?, ?)", (lot_id, json.dumps(lot_data)))
            for name, b_info in snap["buyers"].items():
                c.execute(
                    "INSERT INTO buyers (name, limit_amt, outstanding) VALUES (?, ?, ?)",
                    (name, b_info["limit"], b_info["outstanding"]),
                )
            for u in snap["unmatched"]:
                c.execute("INSERT INTO unmatched (data) VALUES (?)", (json.dumps(u),))
            undo_detail = f"Undid: {row['detail']}"
            _record_audit(c, "undo", None, undo_detail)
            c.commit()
            _sync_cache(c)
            return {"status": "ok", "say": undo_detail}

    cancel_m = re.search(
        r"(?:cancel\s+(?:lot|lott)?\s*(\d+)|(?:lot|lott|लॉट|लोट)\s*(\d+)\s*(?:cancel|रद्द)|रद्द\s*(?:लॉट|लोट)?\s*(\d+))",
        t,
    )
    if cancel_m:
        lot_id = next(g for g in cancel_m.groups() if g is not None)
        with _conn() as c:
            _ensure_tables(c)
            lot = _get_lot(c, lot_id)
            if not lot:
                return repeat(f"Lot {lot_id} not found.")
            if lot.get("cancelled"):
                return repeat(f"Lot {lot_id} is already cancelled.")
            detail = f"Cancelled lot {lot_id}"
            _push_undo(c, detail)
            if lot.get("settlement"):
                b = _get_buyer(c, lot["buyer"])
                b["outstanding"] = max(0.0, b["outstanding"] - lot["settlement"]["buyer_bill"])
                _save_buyer(c, lot["buyer"], b)
                detail += f" (reversed Rs {lot['settlement']['buyer_bill']:.2f} buyer outstanding)"
            lot["cancelled"] = True
            lot["settlement"] = None
            lot["status"] = "cancelled"
            _save_lot(c, lot)
            _record_audit(c, "cancel", lot_id, detail)
            c.commit()
            _sync_cache(c)
            return {"status": "cancelled", "lot": lot, "say": f"Lot {lot_id} cancelled."}

    lot_id = _find(LOT, t)
    rate_val = _find(RATE, t)
    if lot_id and rate_val:
        new_rate = float(rate_val)
        if new_rate <= 0:
            return repeat("Rate must be positive.")
        with _conn() as c:
            _ensure_tables(c)
            lot = _get_lot(c, lot_id)
            if not lot:
                return repeat(f"Lot {lot_id} not found.")
            if lot.get("cancelled"):
                return repeat(f"Lot {lot_id} is cancelled.")
            old_rate = lot["rate"]
            if lot.get("settlement"):
                old_s = lot["settlement"]
                old_payout = old_s["farmer_net"]
                new_s = settle(new_rate, lot["weight"], lot["crates"], lot["advance"])
                new_payout = new_s["farmer_net"]
                b = _get_buyer(c, lot["buyer"])
                delta_bill = new_s["buyer_bill"] - old_s["buyer_bill"]
                exceeds_credit = delta_bill > 0 and (b["outstanding"] + delta_bill > b["limit"])
                negative_net = new_payout < 0
                if exceeds_credit or negative_net:
                    detail = f"Lot {lot_id} rate {old_rate:g} -> {new_rate:g}; held for review"
                    _push_undo(c, detail)
                    b["outstanding"] = max(0.0, b["outstanding"] - old_s["buyer_bill"])
                    _save_buyer(c, lot["buyer"], b)
                    lot["rate"] = new_rate
                    lot["settlement"] = None
                    lot["approved"] = False
                    if exceeds_credit and "credit_limit" not in lot["issues"]:
                        lot["issues"].append("credit_limit")
                    if negative_net and "negative_payout" not in lot["issues"]:
                        lot["issues"].append("negative_payout")
                    lot["status"] = "needs_review"
                    _save_lot(c, lot)
                    _record_audit(c, "rate_change", lot_id, detail)
                    c.commit()
                    _sync_cache(c)
                    return {
                        "status": "needs_review",
                        "lot": lot,
                        "say": f"Lot {lot_id} rate updated to {new_rate:g}. Needs review before settlement.",
                    }
                detail = (
                    f"Lot {lot_id} rate {old_rate:g} -> {new_rate:g}; "
                    f"farmer payout Rs {old_payout:.2f} -> Rs {new_payout:.2f}"
                )
                _push_undo(c, detail)
                b["outstanding"] = max(0.0, b["outstanding"] + delta_bill)
                _save_buyer(c, lot["buyer"], b)
                lot["rate"] = new_rate
                lot["settlement"] = new_s
                _save_lot(c, lot)
                _record_audit(c, "rate_change", lot_id, detail)
                c.commit()
                _sync_cache(c)
                return {
                    "status": lot["status"],
                    "lot": lot,
                    "old_payout": old_payout,
                    "new_payout": new_payout,
                    "say": f"Lot {lot_id} rate updated to {new_rate:g}. Farmer payout changed from Rs {old_payout:.2f} to Rs {new_payout:.2f}.",
                }
            detail = f"Lot {lot_id} rate {old_rate:g} -> {new_rate:g}"
            _push_undo(c, detail)
            lot["rate"] = new_rate
            _refresh(c, lot)
            _save_lot(c, lot)
            _record_audit(c, "rate_change", lot_id, detail)
            c.commit()
            _sync_cache(c)
            return {"status": lot["status"], "lot": lot, "say": f"Lot {lot_id} rate updated to {new_rate:g}."}

    return repeat("Command not understood. Try 'lot 14 rate 45', 'cancel lot 14', or 'undo'.")


def export_csv():
    _sync_cache()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["lot", "farmer", "crop", "weight", "rate", "gross", "commission", "hamali", "advance", "farmer_net", "buyer"])
    for lot in S["lots"].values():
        if lot.get("status") == "settled" and lot.get("settlement"):
            s = lot["settlement"]
            writer.writerow([
                lot["lot"],
                lot.get("farmer") or "",
                lot.get("crop") or "",
                lot.get("weight") or 0,
                lot.get("rate") or 0,
                s["gross"],
                s["commission"],
                s["hamali"],
                s["advance"],
                s["farmer_net"],
                lot.get("buyer") or "",
            ])
    return buf.getvalue()


def slips(lot):
    s = lot["settlement"]
    patti = (
        f"Patti - Lot {lot['lot']}\nFarmer: {lot['farmer']}  Crop: {lot['crop']}\n"
        f"{lot['weight']:g} kg x Rs {lot['rate']:g} = Rs {s['gross']:.2f}\nCommission: -Rs {s['commission']:.2f}\n"
        f"Hamali: -Rs {s['hamali']:.2f}\nAdvance: -Rs {s['advance']:.2f}\nPay farmer: Rs {s['farmer_net']:.2f}"
    )
    bill = (
        f"Bill - Lot {lot['lot']}\nBuyer: {lot['buyer']}\n{lot['crop']} {lot['weight']:g} kg x Rs {lot['rate']:g}\n"
        f"Total due: Rs {s['buyer_bill']:.2f}"
    )
    return {"patti": patti, "bill": bill}


init_db()
