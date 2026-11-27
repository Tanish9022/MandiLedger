# MandiLedger

Voice capture layer for mandi agents and munshis (India Runs on Voice, Round 2 prototype).
Theme: Livelihoods and small business. State: Maharashtra.

One core flow: speak the auction bid -> speak the weight -> deterministic engine settles commission,
hamali and advances -> patti and buyer bill. It refuses to guess and asks for confirmation instead.

## Run (no secret keys needed)
    docker compose up --build
Open http://localhost:8000 (Chrome recommended for the microphone).

## Run tests
    python3 -m unittest discover -s tests
    node --test tests/test_queue.mjs

## Offline behavior & limits
- **App shell**: `app/static/sw.js` and `app/static/manifest.webmanifest` cache the UI shell so MandiLedger opens with no signal and can be installed to a phone home screen.
- **Offline queue**: While offline, push-to-talk is disabled ("Voice needs signal") and typed auction/weight entries are stored in `localStorage` (`ml_offline_queue_v1`). Nothing is settled or shown as a payout while offline.
- **Reconnect sync**: When signal returns (or **Send now** is tapped), queued entries are sent in original order through `/api/auction` and `/api/weight`. Any entry that needs a repeat stays in the queue with a failed status and reason; the rest continue syncing.
- **Limits**: Browser `SpeechRecognition` requires connectivity in Chrome, so offline entry is text-only. First-ever visit with zero signal and no prior cache shows a standalone "No signal" retry screen.

## Try the demo
Press the sample buttons in order: auction "Lot 14" then weight "Lot 14" (settles). Then try the failure cases:
- weight "Lot 99" -> goes to Unmatched weights, assign it later
- auction "Lot 5, Ramesh ..." -> two farmers share the name, tap the right one
- auction "Lot 7 ... Patil Fruits" then weight "Lot 7" -> credit limit, approve to settle
- low speech confidence (< 0.80) -> asks to repeat

## How voice works
Push-to-talk uses the browser's built-in speech recognition (no key, no server cost). Marathi/Hindi accuracy
depends on the browser, so a typed fallback and sample phrases are included. The parser and engine are plain
rule-based code (app/parser.py, app/engine.py), so no AI key is required for the core flow.

## Limits (honest)
- Numbers must arrive as digits (browsers usually transcribe them that way). Spoken number words are not parsed yet.
- Farmer and crop names come from a small seeded dictionary. Commission and hamali rates are example defaults.
- Data is in memory and resets on restart. No auth, no real WhatsApp sending (a share link is used).
- Not tested against real mandi noise yet.
