import { dequeue, enqueue, loadQueue, order, retry, saveQueue } from "./queue.js";

let online = typeof navigator !== "undefined" ? navigator.onLine : true;
let hideTimer = null;
const listeners = new Set();

export function isOnline() {
  return online;
}

export function onConnectionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(mode, text = "") {
  listeners.forEach((fn) => fn({ online, mode, text }));
}

export function setConnection(nextOnline, mode = null, text = "") {
  online = nextOnline;
  clearTimeout(hideTimer);
  notify(mode || (online ? "online" : "offline"), text);
  if (online && mode !== "syncing") {
    hideTimer = setTimeout(() => notify("hidden", ""), 3000);
  }
}

async function request(path, body) {
  try {
    const r = await fetch(`/api/${path}`, {
      method: body !== undefined ? "POST" : "GET",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!online) setConnection(true, "online");
    return await r.json();
  } catch (err) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setConnection(false, "offline");
    } else if (err instanceof TypeError) {
      setConnection(false, "offline");
    }
    throw err;
  }
}

export const api = {
  state: () => request("state"),
  auction: (text, confidence = 1) => request("auction", { text, confidence }),
  weight: (text, confidence = 1) => request("weight", { text, confidence }),
  command: (text, confidence = 1) => request("command", { text, confidence }),
  confirm: (lot, farmer = null, approve = false) => request("confirm", { lot, farmer, approve }),
  assign: (index, lot) => request("assign", { index, lot }),
  reset: () => request("reset", {}),
  speechStatus: () => request("speech/status"),
};

export function queueEntry(kind, text) {
  const next = enqueue(loadQueue(), { kind, text });
  saveQueue(next);
  return next;
}

export function removeQueued(id) {
  const next = dequeue(loadQueue(), id);
  saveQueue(next);
  return next;
}

export async function syncQueue(onProgress) {
  const items = order(loadQueue());
  if (!items.length) return { sent: 0, settled: 0, review: 0, failed: 0 };

  setConnection(true, "syncing", `Back online: sending ${items.length} entries`);
  let sent = 0;
  let settled = 0;
  let review = 0;
  let failed = 0;
  let current = items;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (onProgress) onProgress(`Sending ${i + 1} of ${items.length}`);
    try {
      const res = item.kind === "w"
        ? await api.weight(item.text, 1)
        : await api.auction(item.text, 1);

      if (res.status === "repeat") {
        failed++;
        current = retry(current, item.id, res.say || "Needs repeat");
      } else {
        sent++;
        if (res.status === "settled") settled++;
        if (res.status === "needs_review") review++;
        current = dequeue(current, item.id);
      }
      saveQueue(current);
      if (onProgress) onProgress(`Sending ${i + 1} of ${items.length}`, res);
    } catch {
      failed++;
      current = retry(current, item.id, "Connection lost");
      saveQueue(current);
      break;
    }
  }

  setConnection(true, "online");
  return { sent, settled, review, failed };
}

