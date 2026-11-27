import { getLang } from "./ui.js";

const SR = typeof window !== "undefined"
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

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

export function attachHoldToTalk(btn, { onTranscript, onStatus, onLiveText } = {}) {
  if (!btn) return () => {};
  let rec = null;

  const start = (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    if (!SR) {
      if (onStatus) onStatus("Voice needs Chrome. Use the typing box.", true);
      return;
    }
    try {
      rec = new SR();
      rec.lang = getLang();
      rec.interimResults = true;
      rec.onresult = (ev) => {
        const last = ev.results[ev.results.length - 1];
        const alt = last[0];
        if (onLiveText) onLiveText(alt.transcript);
        if (last.isFinal && onTranscript) {
          onTranscript(alt.transcript, alt.confidence || 1);
        }
      };
      rec.onerror = (ev) => {
        btn.classList.remove("on");
        const blocked = ev && (ev.error === "not-allowed" || ev.error === "service-not-allowed");
        const msg = blocked
          ? "Microphone is blocked. Allow mic access in browser settings or use the typing box."
          : "Mic problem. Use the typing box instead.";
        if (onStatus) onStatus(msg, true);
      };
      rec.start();
      btn.classList.add("on");
    } catch {
      btn.classList.remove("on");
      if (onStatus) onStatus("Microphone could not start. Use the typing box.", true);
    }
  };

  const stop = () => {
    btn.classList.remove("on");
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if recognition already ended
      }
    }
  };

  btn.addEventListener("pointerdown", start);
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointerleave", stop);
  btn.addEventListener("pointercancel", stop);

  return () => {
    btn.removeEventListener("pointerdown", start);
    btn.removeEventListener("pointerup", stop);
    btn.removeEventListener("pointerleave", stop);
    btn.removeEventListener("pointercancel", stop);
  };
}

