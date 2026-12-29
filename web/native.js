/* ==========================================================================
   Kitaabie — Native App Polish Helpers
   - 1s pixel sprite opening splash (runs once per tab launch!)
   - Subtle device haptics (Android/supporting phones)
   - Web Audio tactile SFX: rubber-stamp thud & wax-seal chime (zero MP3s!)
   - Service worker registration for real PWA Home Screen install
   - Last-read chapter memory per book (localStorage)
   ========================================================================== */

const LAST_CHAPTER_KEY = "kitaabie-last-chapters";

/* Safe JSON fetch helper: handles plain-text proxy errors (like "rate limited")
   and quietly retries once on 429 / 503 before showing a calm error message. */
window.apiFetchJson = async function apiFetchJson(
  url,
  options = {},
  fallbackMsg = "something went wrong — please try again"
) {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const res = await fetch(url, options);
    const rawText = await res.text();
    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    const lower = (rawText || "").toLowerCase();
    const isRateLimited =
      res.status === 429 ||
      lower.includes("rate limit") ||
      lower.includes("too many requests");
    const isTransient = res.status === 503 || res.status === 502;

    if ((isRateLimited || isTransient) && attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 1400));
      continue;
    }

    if (!res.ok) {
      if (data && typeof data.detail === "string" && data.detail.trim()) {
        throw new Error(data.detail);
      }
      if (data && data.error && typeof data.error.message === "string") {
        throw new Error(data.error.message);
      }
      if (isRateLimited) {
        throw new Error("busy right now — wait a few seconds and try again");
      }
      if (isTransient) {
        throw new Error("server hiccup — please try again in a moment");
      }
      throw new Error(fallbackMsg);
    }

    if (data === null) {
      if (isRateLimited) {
        throw new Error("busy right now — wait a few seconds and try again");
      }
      throw new Error(fallbackMsg);
    }
    return data;
  }
  throw new Error(fallbackMsg);
};

/* Soft device haptic feedback (respects devices without vibration cleanly) */
window.kitaabieHaptic = function kitaabieHaptic(pattern = 10) {
  try {
    if (navigator && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
};

function _isMuted() {
  return localStorage.getItem("kitaabie-flip-muted") === "1";
}

function _getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!window._kitaabieSfxCtx) window._kitaabieSfxCtx = new Ctx();
  if (window._kitaabieSfxCtx.state === "suspended") {
    window._kitaabieSfxCtx.resume().catch(() => {});
  }
  return window._kitaabieSfxCtx;
}

/* Soft muted rubber-stamp thud when Sarvam Prism stamps a recall page */
window.playStampThud = function playStampThud() {
  if (_isMuted()) return;
  try {
    const ctx = _getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.13);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // ignore
  }
};

/* Gentle warm two-note bell chime when Today's Wax Seal completes */
window.playSealChime = function playSealChime() {
  if (_isMuted()) return;
  try {
    const ctx = _getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.56);
    });
  } catch {
    // ignore
  }
};

/* Remember where the reader left off inside each book */
window.saveLastChapter = function saveLastChapter(bookId, chapterId) {
  if (!bookId || !chapterId) return;
  try {
    const map = JSON.parse(localStorage.getItem(LAST_CHAPTER_KEY) || "{}");
    map[bookId] = chapterId;
    localStorage.setItem(LAST_CHAPTER_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
};

window.getLastChapter = function getLastChapter(bookId) {
  try {
    const map = JSON.parse(localStorage.getItem(LAST_CHAPTER_KEY) || "{}");
    return map[bookId] || null;
  } catch {
    return null;
  }
};

/* Crisp 1-second pixel book opening sprite (runs once per tab session) */
function runOpeningSplash() {
  const splash = document.getElementById("kitaabie-splash");
  if (!splash) return;

  const reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const alreadyShown = sessionStorage.getItem("kitaabie-splashed") === "1";

  if (reduceMotion || alreadyShown) {
    splash.remove();
    return;
  }
  sessionStorage.setItem("kitaabie-splashed", "1");

  const sprite = document.getElementById("splash-sprite");
  let frame = 0;
  const tick = setInterval(() => {
    frame += 1;
    if (sprite) sprite.dataset.frame = String(Math.min(3, frame));
    if (frame >= 3) clearInterval(tick);
  }, 210);

  setTimeout(() => {
    splash.classList.add("fade-out");
    setTimeout(() => splash.remove(), 420);
  }, 980);
}

/* Register Service Worker for true Home Screen PWA install */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

document.addEventListener("DOMContentLoaded", runOpeningSplash);
