import assert from "node:assert/strict";
import test from "node:test";
import { attachHoldToTalk, buildTranscript, mapSpeechError } from "../app/static/js/voice.js";

function makeButton() {
  const listeners = new Map();
  const classes = new Set();
  return {
    disabled: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      has: (c) => classes.has(c),
    },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener: (ev, fn) => {
      if (!listeners.has(ev)) return;
      listeners.set(ev, listeners.get(ev).filter((f) => f !== fn));
    },
    emit: (ev, payload = { preventDefault() {} }) => {
      for (const fn of listeners.get(ev) || []) fn(payload);
    },
  };
}

test("buildTranscript combines final and interim segments without overwriting finals", () => {
  const step1 = buildTranscript("", [
    Object.assign([{ transcript: "Lot 14", confidence: 0.9 }], { isFinal: false }),
  ]);
  assert.equal(step1.text, "Lot 14");
  assert.equal(step1.finalText, "");
  assert.equal(step1.interimText, "Lot 14");

  const step2 = buildTranscript("", [
    Object.assign([{ transcript: "Lot 14 Ramesh Indapur", confidence: 0.95 }], { isFinal: true }),
    Object.assign([{ transcript: "onion twenty", confidence: 0.8 }], { isFinal: false }),
  ]);
  assert.equal(step2.finalText, "Lot 14 Ramesh Indapur");
  assert.equal(step2.interimText, "onion twenty");
  assert.equal(step2.text, "Lot 14 Ramesh Indapur onion twenty");
});

test("buildTranscript preserves existing input prefix and deduplicates repeated finals", () => {
  const res = buildTranscript("Lot 14", [
    Object.assign([{ transcript: "Ramesh Indapur", confidence: 0.92 }], { isFinal: true }),
    Object.assign([{ transcript: "Ramesh Indapur", confidence: 0.92 }], { isFinal: true }),
    Object.assign([{ transcript: "rate forty two", confidence: 0.96 }], { isFinal: true }),
  ]);
  assert.equal(res.finalText, "Ramesh Indapur rate forty two");
  assert.equal(res.text, "Lot 14 Ramesh Indapur rate forty two");
});

test("attachHoldToTalk manages start, progressive interim updates, stop, and final retention", () => {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.stopped = false;
      instances.push(this);
    }
    start() { this.started = true; }
    stop() {
      this.stopped = true;
      if (this.onend) this.onend();
    }
  }

  const btn = makeButton();
  let inputValue = "Lot 14";
  const liveUpdates = [];
  let finalResult = null;

  const detach = attachHoldToTalk(btn, {
    Recognition: FakeRecognition,
    getPrefix: () => inputValue,
    onLiveText: (t) => {
      inputValue = t;
      liveUpdates.push(t);
    },
    onFinal: (t) => {
      inputValue = t;
      finalResult = t;
    },
  });

  btn.emit("pointerdown");
  assert.equal(instances.length, 1);
  assert.equal(instances[0].interimResults, true);
  assert.equal(instances[0].continuous, true);
  assert.equal(btn.classList.has("on"), true);

  // Repeated pointerdown while holding should be ignored
  btn.emit("pointerdown");
  assert.equal(instances.length, 1);

  // Interim speech arrives progressively
  instances[0].onresult({
    results: [
      Object.assign([{ transcript: "Ramesh Indapur", confidence: 0.9 }], { isFinal: false }),
    ],
  });
  assert.equal(inputValue, "Lot 14 Ramesh Indapur");

  // Finalized segment + new interim segment
  instances[0].onresult({
    results: [
      Object.assign([{ transcript: "Ramesh Indapur", confidence: 0.95 }], { isFinal: true }),
      Object.assign([{ transcript: "onion twenty crates rate 42", confidence: 0.9 }], { isFinal: false }),
    ],
  });
  assert.equal(inputValue, "Lot 14 Ramesh Indapur onion twenty crates rate 42");
  assert.equal(liveUpdates.length, 2);

  // Release button stops recognition and retains final text
  btn.emit("pointerup");
  assert.equal(instances[0].stopped, true);
  assert.equal(btn.classList.has("on"), false);
  assert.equal(finalResult, "Lot 14 Ramesh Indapur onion twenty crates rate 42");

  detach();
});

test("attachHoldToTalk handles unsupported browser and error codes cleanly", () => {
  const btn = makeButton();
  const statuses = [];
  attachHoldToTalk(btn, {
    Recognition: null,
    onStatus: (msg, isBad) => statuses.push({ msg, isBad }),
  });
  btn.emit("pointerdown");
  assert.equal(statuses[0].isBad, true);
  assert.match(statuses[0].msg, /Voice needs Chrome/);

  assert.match(mapSpeechError("not-allowed"), /Microphone is blocked/);
  assert.match(mapSpeechError("audio-capture"), /No microphone found/);
  assert.match(mapSpeechError("no-speech"), /No speech detected/);
  assert.match(mapSpeechError("network"), /needs internet/);
});

test("attachHoldToTalk restarts on pause/onend while holding and preserves full transcript without premature finalization", () => {
  const instances = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.stopped = false;
      instances.push(this);
    }
    start() { this.started = true; }
    stop() {
      this.stopped = true;
      if (this.onend) this.onend();
    }
  }

  const btn = makeButton();
  let inputValue = "";
  let finalCalls = 0;
  let finalText = "";

  attachHoldToTalk(btn, {
    Recognition: FakeRecognition,
    getPrefix: () => inputValue,
    onLiveText: (t) => { inputValue = t; },
    onFinal: (t) => {
      finalCalls += 1;
      finalText = t;
      inputValue = t;
    },
  });

  // 1. User presses and holds mic
  btn.emit("pointerdown");
  assert.equal(instances.length, 1);

  // 2. User speaks first phrase, then pauses 3s
  instances[0].onresult({
    results: [
      Object.assign([{ transcript: "Lot 25", confidence: 0.94 }], { isFinal: true }),
    ],
  });
  assert.equal(inputValue, "Lot 25");

  // Browser emits no-speech + onend during natural pause while user is STILL holding
  instances[0].onerror({ error: "no-speech" });
  instances[0].onend();

  // Must NOT finalize prematurely; must restart session 2 while keeping "Lot 25"
  assert.equal(finalCalls, 0);
  assert.equal(btn.classList.has("on"), true);
  assert.equal(instances.length, 2);

  // 3. User speaks second phrase after pause
  instances[1].onresult({
    results: [
      Object.assign([{ transcript: "Ramesh Indapur onion twenty crates", confidence: 0.92 }], { isFinal: true }),
    ],
  });
  assert.equal(inputValue, "Lot 25 Ramesh Indapur onion twenty crates");

  // Another pause/onend -> restarts session 3
  instances[1].onend();
  assert.equal(finalCalls, 0);
  assert.equal(instances.length, 3);

  // 4. User speaks final phrase
  instances[2].onresult({
    results: [
      Object.assign([{ transcript: "rate 42 buyer Suresh Traders 5000 advance", confidence: 0.95 }], { isFinal: true }),
    ],
  });
  assert.equal(
    inputValue,
    "Lot 25 Ramesh Indapur onion twenty crates rate 42 buyer Suresh Traders 5000 advance",
  );

  // 5. User releases mic -> stops cleanly, fires onFinal ONCE, does NOT restart
  btn.emit("pointerup");
  assert.equal(instances[2].stopped, true);
  assert.equal(instances.length, 3);
  assert.equal(finalCalls, 1);
  assert.equal(
    finalText,
    "Lot 25 Ramesh Indapur onion twenty crates rate 42 buyer Suresh Traders 5000 advance",
  );
  assert.equal(btn.classList.has("on"), false);
});

test("attachHoldToTalk does not restart on fatal network error", () => {
  const instances = [];
  class FakeRecognition {
    constructor() { instances.push(this); }
    start() {}
    stop() {}
  }

  const btn = makeButton();
  const statuses = [];
  attachHoldToTalk(btn, {
    Recognition: FakeRecognition,
    onStatus: (msg, isBad) => statuses.push({ msg, isBad }),
  });

  btn.emit("pointerdown");
  instances[0].onerror({ error: "network" });
  instances[0].onend();

  assert.equal(instances.length, 1);
  assert.equal(btn.classList.has("on"), false);
  assert.equal(statuses.some((s) => s.isBad && /needs internet/.test(s.msg)), true);
});
