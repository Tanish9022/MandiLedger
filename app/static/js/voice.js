import { getLang } from "./ui.js";

const SR = typeof window !== "undefined"
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

const MAX_AUTO_RESTARTS = 20;
const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture", "network"]);

export function hasSpeechRecognition() {
  return Boolean(SR);
}

export function speechSupportMessage() {
  return SR
    ? "Voice ready. Hold the button and speak."
    : "Voice needs Chrome. Use the typing box.";
}

export function speak(text) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getLang();
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore speech synthesis errors on unsupported devices
  }
}

/**
 * Combine a pre-existing input prefix with SpeechRecognitionResultList segments
 * without overwriting confirmed final segments with later interim results or
 * duplicating words.
 */
export function buildTranscript(prefix, results) {
  const finals = [];
  const interims = [];
  let confSum = 0;
  let confCount = 0;

  const list = results ? Array.from(results) : [];
  for (const res of list) {
    const alt = res && res[0] ? res[0] : res;
    const chunk = String(alt && alt.transcript ? alt.transcript : "").trim();
    if (!chunk) continue;
    if (res.isFinal) {
      if (finals[finals.length - 1] !== chunk) {
        finals.push(chunk);
      }
      if (typeof alt.confidence === "number" && alt.confidence > 0) {
        confSum += alt.confidence;
        confCount += 1;
      }
    } else {
      interims.push(chunk);
    }
  }

  const finalText = finals.join(" ").trim();
  const interimText = interims.join(" ").trim();
  const spokenText = [finalText, interimText].filter(Boolean).join(" ").trim();
  const cleanPrefix = String(prefix || "").trim();
  const text = [cleanPrefix, spokenText].filter(Boolean).join(" ").trim();
  const confidence = confCount > 0 ? confSum / confCount : 1;

  return { text, finalText, interimText, spokenText, confidence };
}

export function mapSpeechError(errorCode) {
  if (errorCode === "not-allowed" || errorCode === "service-not-allowed") {
    return "Microphone is blocked. Allow mic access in browser settings or use the typing box.";
  }
  if (errorCode === "audio-capture") {
    return "No microphone found. Connect a mic or use the typing box.";
  }
  if (errorCode === "no-speech") {
    return "No speech detected. Hold the button and speak clearly.";
  }
  if (errorCode === "network") {
    return "Speech service needs internet. Use the typing box.";
  }
  return "Mic problem. Use the typing box instead.";
}

export function attachHoldToTalk(
  btn,
  { getPrefix, onTranscript, onStatus, onLiveText, onFinal, Recognition = SR } = {},
) {
  if (!btn) return () => {};
  let rec = null;
  let userHolding = false;
  let fatalError = false;
  let restartCount = 0;
  let prefix = "";
  let sessionSpoken = "";
  let latest = { text: "", finalText: "", interimText: "", spokenText: "", confidence: 1 };

  const finalize = () => {
    btn.classList.remove("on");
    rec = null;
    if (onFinal) onFinal(latest.text, latest.confidence, latest);
    if (onTranscript && (sessionSpoken || latest.spokenText)) {
      onTranscript(latest.text, latest.confidence, latest);
    }
  };

  const startSession = () => {
    if (!userHolding || fatalError) return;
    try {
      rec = new Recognition();
      rec.lang = getLang();
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = (ev) => {
        latest = buildTranscript(prefix, ev && ev.results ? ev.results : []);
        if (latest.spokenText) {
          sessionSpoken = latest.spokenText;
        }
        if (onLiveText) onLiveText(latest.text, latest);
      };
      rec.onerror = (ev) => {
        const err = ev && ev.error;
        if (err === "no-speech" && userHolding) {
          // Natural pause while still holding; let onend restart cleanly
          return;
        }
        if (FATAL_ERRORS.has(err) || !userHolding) {
          fatalError = true;
          userHolding = false;
          btn.classList.remove("on");
          if (onStatus) onStatus(mapSpeechError(err), true);
        }
      };
      rec.onend = () => {
        rec = null;
        if (userHolding && !fatalError && restartCount < MAX_AUTO_RESTARTS) {
          // Browser ended recognition on a natural pause while user is still holding:
          // preserve finalized transcript in prefix and restart cleanly.
          restartCount += 1;
          prefix = latest.text;
          startSession();
          return;
        }
        userHolding = false;
        finalize();
      };
      rec.start();
    } catch {
      userHolding = false;
      rec = null;
      btn.classList.remove("on");
      if (onStatus) onStatus("Microphone could not start. Use the typing box.", true);
    }
  };

  const start = (e) => {
    e.preventDefault();
    if (btn.disabled || userHolding) return;
    if (!Recognition) {
      if (onStatus) onStatus("Voice needs Chrome. Use the typing box.", true);
      return;
    }
    userHolding = true;
    fatalError = false;
    restartCount = 0;
    sessionSpoken = "";
    prefix = typeof getPrefix === "function" ? String(getPrefix() || "").trim() : "";
    latest = { text: prefix, finalText: "", interimText: "", spokenText: "", confidence: 1 };
    btn.classList.add("on");
    if (onStatus) onStatus("Listening... speak now.", false);
    startSession();
  };

  const stop = () => {
    if (!userHolding) return;
    userHolding = false;
    btn.classList.remove("on");
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if recognition already ended
      }
    } else {
      finalize();
    }
  };

  btn.addEventListener("pointerdown", start);
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointerleave", stop);
  btn.addEventListener("pointercancel", stop);

  return () => {
    userHolding = false;
    btn.removeEventListener("pointerdown", start);
    btn.removeEventListener("pointerup", stop);
    btn.removeEventListener("pointerleave", stop);
    btn.removeEventListener("pointercancel", stop);
  };
}
