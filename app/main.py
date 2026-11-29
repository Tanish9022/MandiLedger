from fastapi import FastAPI, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import ledger, speech

app = FastAPI(title="MandiLedger")
ledger.init_db()


@app.get("/health")
def health():
    """Minimal liveness/readiness check verifying SQLite database access."""
    try:
        with ledger._conn() as conn:
            conn.execute("SELECT 1").fetchone()
        return {"status": "ok", "database": "ok"}
    except Exception:
        return JSONResponse(status_code=503, content={"status": "error", "database": "unavailable"})


class Speech(BaseModel):
    text: str
    confidence: float = 1.0


class Command(BaseModel):
    text: str
    confidence: float = 1.0


class Confirm(BaseModel):
    lot: str
    farmer: str | None = None
    approve: bool = False


class Assign(BaseModel):
    index: int
    lot: str


@app.get("/api/state")
def state():
    ledger._sync_cache()
    lots = list(ledger.S["lots"].values())
    for lot in lots:
        lot["slips"] = ledger.slips(lot) if lot.get("settlement") else None
    return {
        "lots": lots,
        "unmatched": ledger.S["unmatched"],
        "buyers": ledger.BUYERS,
        "audit": ledger.S["audit"],
        "stt": speech.status_info(),
    }


@app.get("/api/speech/status")
def speech_status():
    return speech.status_info()


@app.get("/api/export.csv")
def export_csv():
    return Response(
        content=ledger.export_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mandi_export.csv"},
    )


@app.post("/api/auction")
def auction(s: Speech):
    return ledger.add_auction(s.text, s.confidence)


@app.post("/api/weight")
def weight(s: Speech):
    return ledger.add_weight(s.text, s.confidence)


@app.post("/api/command")
def command(c: Command):
    return ledger.command(c.text, c.confidence)


@app.post("/api/confirm")
def confirm(c: Confirm):
    return ledger.confirm(c.lot, c.farmer, c.approve)


@app.post("/api/assign")
def assign(a: Assign):
    return ledger.assign_unmatched(a.index, a.lot)


@app.post("/api/reset")
def reset():
    ledger.reset()
    return {"ok": True}


app.mount("/", StaticFiles(directory="app/static", html=True), name="static")
