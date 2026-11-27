const QUEUE_KEY = "ml_offline_queue_v1";

export function loadQueue(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQueue(items, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function enqueue(queue, entry) {
  const item = {
    id: entry.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: entry.kind,
    text: String(entry.text || "").trim(),
    time: entry.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    status: entry.status || "queued",
    error: entry.error || null,
  };
  return [...queue, item];
}

export function dequeue(queue, id) {
  return queue.filter((item) => item.id !== id);
}

export function order(queue) {
  return [...queue];
}

export function retry(queue, id, errorMsg = null) {
  return queue.map((item) =>
    item.id === id
      ? { ...item, status: errorMsg ? "failed" : "queued", error: errorMsg }
      : item
  );
}

