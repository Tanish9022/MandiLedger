# MandiLedger

Voice-first mandi operations and accounting platform for Indian agricultural market yards (State: Maharashtra).

One core flow: speak or type the auction bid -> speak or type the weight -> deterministic `Decimal` engine settles commission, hamali, and advances -> patti and buyer bill. When speech confidence is below `0.80` or buyer credit limits / farmer identity are ambiguous, MandiLedger refuses to guess and routes the lot for confirmation.

*(Development note: Built using Wispr Flow as an OS-level dictation tool during development; in-app voice capture uses the browser's built-in `SpeechRecognition` API with zero mandatory API keys.)*

## Architecture

- **Backend:** Python + FastAPI ([app/main.py](app/main.py)) with rule-based multilingual parser ([app/parser.py](app/parser.py)), deterministic `Decimal` settlement engine ([app/engine.py](app/engine.py)), and SQLite persistence ([app/ledger.py](app/ledger.py)).
- **Frontend:** Vanilla JavaScript ES-module PWA ([app/static/index.html](app/static/index.html), 12 hash-routed screens) with an offline `localStorage` queue ([app/static/js/queue.js](app/static/js/queue.js)) and Service Worker ([app/static/sw.js](app/static/sw.js)).
- **Database:** SQLite persisted at `MANDI_DB_PATH` (defaults to `/data/mandi.db` when `/data` is writable, or `./data/mandi.db` locally).

## Environment Variables

See [.env.example](.env.example):

| Variable | Default | Purpose |
|---|---|---|
| `MANDI_DB_PATH` | `/data/mandi.db` (or `./data/mandi.db` locally) | Path to SQLite database file |
| `PORT` | `8000` | HTTP port bound by Uvicorn (`0.0.0.0:$PORT`) |
| `STT_API_KEY` | *(unset)* | Optional server-side STT key (browser Web Speech API is used when unset) |

## Local Development Setup

```bash
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## Local Docker Setup (Recommended)

```bash
docker compose up --build -d
```

- **App URL:** `http://localhost:8000` (Google Chrome recommended for microphone access)
- **Health Check:** `GET http://localhost:8000/health` -> `{"status": "ok", "database": "ok"}`
- **Persistence:** SQLite data is stored in the `mandi_data` named volume mounted at `/data` (`MANDI_DB_PATH=/data/mandi.db`) and survives container restarts (`docker compose down && docker compose up -d`).

## Run Tests

```bash
python -m unittest discover -s tests -v
node --test tests/*.mjs
```

## Deployment Options

### Option 1: Render Full-Stack Deployment (Primary — Backend + Static PWA)
[render.yaml](render.yaml) configures a single Docker web service (`mandiledger-api`) running both FastAPI and `app/static`:
- **Runtime / Plan:** `docker`, paid `starter` plan (required for persistent disk), region `singapore`.
- **Persistent Disk:** `mandiledger-data` mounted at `/data` (`1 GB`), with `MANDI_DB_PATH=/data/mandi.db`.
- **Health Check:** `/health`.
- **Important:** Render's free ephemeral filesystem does **not** provide durable SQLite persistence. A Render persistent disk is required and supports **one service instance only**.

### Option 2: Vercel Static Frontend + Render Backend Proxy
[vercel.json](vercel.json) configures Vercel to serve **only** the static PWA (`app/static`) and proxy `/api/*` and `/health` to Render. *(Do not deploy the SQLite-backed FastAPI backend as a Vercel Function; serverless functions do not provide durable SQLite storage.)*
- Before deploying on Vercel, replace `REPLACE_WITH_ACTUAL_RENDER_HOST.onrender.com` in [vercel.json](vercel.json) with your actual Render service hostname.
- **Vercel Project Settings:**
  - Framework Preset: `Other`
  - Root Directory: repository root (`.`)
  - Output Directory: `app/static`
  - Build Command: *(none)*

### Option 3: Generic Docker Hosting
Build and run [Dockerfile](Dockerfile) on any Docker-compatible host:
- Mount a persistent volume at `/data` and set `MANDI_DB_PATH=/data/mandi.db`.
- Container binds `0.0.0.0:${PORT:-8000}` and exposes `GET /health`.
- Run a **single instance** while using local SQLite storage.

## Backup & Restore (SQLite)

Create a consistent online backup from a running Docker Compose container:

```bash
docker compose exec mandiledger python -c "import sqlite3; src=sqlite3.connect('/data/mandi.db'); dst=sqlite3.connect('/data/mandi.backup.db'); src.backup(dst); dst.close(); src.close()"
docker cp mandiledger-mandiledger-1:/data/mandi.backup.db ./mandi.backup.db
```

Restore by copying the backup file back to `/data/mandi.db` while the container is stopped, ensuring ownership remains `appuser` (`uid=999`).

## Offline Behavior & Voice Limits

- **App shell:** `app/static/sw.js` and `app/static/manifest.webmanifest` cache the UI shell so MandiLedger opens with no signal.
- **Offline queue:** While offline, push-to-talk is disabled ("Voice needs signal") and typed auction/weight entries are stored in `localStorage` (`ml_offline_queue_v1`). Nothing is settled while offline; queued entries sync FIFO on reconnect.
- **Multilingual numbers:** `app/parser.py` converts English, Romanized Hindi/Marathi, and Devanagari number words (`0-99`, compound hundreds, `hundred`/`sau`/`shambhar`, `thousand`/`hazaar`, `lakh`) and Devanagari digits (`०-९`), plus context-aware `Lot` matching.
- **No auth / WhatsApp API:** Prototype has no login/RBAC; WhatsApp sharing uses `https://wa.me/?text=...` links.

## Troubleshooting

- **Microphone blocked or unavailable:** Use **Google Chrome** on `http://localhost:8000` (or an `https://` origin in production; `SpeechRecognition` requires a secure context) and allow microphone permission when prompted. If unavailable, use the typing box and **Submit** button.
- **Stale UI after deployment:** Perform a hard reload (`Ctrl+Shift+R`) so `app/static/sw.js` activates the latest cache.
