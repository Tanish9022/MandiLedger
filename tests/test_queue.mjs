import assert from "node:assert/strict";
import test from "node:test";
import { dequeue, enqueue, loadQueue, order, retry, saveQueue } from "../app/static/js/queue.js";

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("enqueue, order, and dequeue preserve FIFO order", () => {
  let q = [];
  q = enqueue(q, { id: "1", kind: "a", text: "Lot 14, Ramesh Baramati, tamatar, rate 42, buyer Suresh Traders", time: "10:00" });
  q = enqueue(q, { id: "2", kind: "w", text: "Lot 14, 18 crate, 340 kilo", time: "10:01" });
  assert.deepEqual(order(q).map((x) => x.id), ["1", "2"]);
  q = dequeue(q, "1");
  assert.deepEqual(order(q).map((x) => x.id), ["2"]);
});

test("retry marks failed reason and resets to queued when cleared", () => {
  let q = enqueue([], { id: "10", kind: "a", text: "bad entry", time: "10:05" });
  q = retry(q, "10", "Missing: rate");
  assert.equal(q[0].status, "failed");
  assert.equal(q[0].error, "Missing: rate");
  q = retry(q, "10", null);
  assert.equal(q[0].status, "queued");
  assert.equal(q[0].error, null);
});

test("saveQueue and loadQueue persist across reloads", () => {
  const storage = makeStorage();
  const q = enqueue([], { id: "9", kind: "w", text: "Lot 7, 10 crate, 200 kilo", time: "10:10" });
  saveQueue(q, storage);
  const loaded = loadQueue(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].text, "Lot 7, 10 crate, 200 kilo");
});

