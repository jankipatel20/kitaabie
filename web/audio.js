/* ==========================================================================
   Kitaabie — Living Audio & Duck-before-Pause Barge-In (Step 4)
   - Read Aloud: actual book page read by Bulbul v4 Flash w/ golden highlight
   - Discuss This Page: optional 2-host Meera & Kabir chai-break chat
   - Tap/Space Interrupt + Toggleable Hands-Free Live Barge-In (duck <450ms!)
   - Auto-mirrors ANY spoken/typed language (Gujlish, Hinglish, Tamil, English)
   ========================================================================== */

const audioState = {
  mode: "read-aloud", // "read-aloud" | "debate"
  language: "hinglish",
  loadedLanguage: null, // Language currently loaded in audioState.segments!
  langMenuOpen: false,
  segments: [], // [{ index, speaker, text, spoken_text, audio_b64 }]
  activeIdx: -1,
  isPlaying: false,
  isLoading: false,
  isInterrupting: false,
  player: null,
  statusNote: "",
  interruptHistory: [], // [{ question, reply, lang, speaker }]

  // Hands-free duck-before-pause barge-in state
  liveBargeIn: false,
  bargeStream: null,
  bargeCtx: null,
  bargeAnalyser: null,
  bargeRaf: null,
  speechStartAt: null,
  isDucked: false,
  isCapturingBarge: false,
  bargeRecorder: null,
  silenceStartAt: null,
  manualRecorder: null,
  isManualRecording: false,
};

function stopPlayback({ keepPosition = false } = {}) {
  if (audioState.player) {
    try {
      audioState.player.pause();
    } catch {
      // ignore
    }
    audioState.player = null;
  }
  audioState.isPlaying = false;
  clearHighlightLine();
  if (!keepPosition) {
    audioState.activeIdx = -1;
  }
}

function stopBargeInMic() {
  if (audioState.bargeRaf) {
    cancelAnimationFrame(audioState.bargeRaf);
    audioState.bargeRaf = null;
  }
  if (audioState.bargeRecorder && audioState.bargeRecorder.state === "recording") {
    try {
      audioState.bargeRecorder.stop();
    } catch {
      // ignore
    }
  }
  if (audioState.bargeStream) {
    audioState.bargeStream.getTracks().forEach((t) => t.stop());
    audioState.bargeStream = null;
  }
  if (audioState.bargeCtx) {
    audioState.bargeCtx.close().catch(() => {});
    audioState.bargeCtx = null;
  }
  audioState.bargeAnalyser = null;
  audioState.liveBargeIn = false;
  audioState.isDucked = false;
  audioState.isCapturingBarge = false;
  audioState.speechStartAt = null;
}

window.stopKitaabieAudio = function stopKitaabieAudio() {
  stopPlayback();
  stopBargeInMic();
  if (audioState.manualRecorder && audioState.manualRecorder.state === "recording") {
    try {
      audioState.manualRecorder.stop();
    } catch {
      // ignore
    }
  }
  audioState.isManualRecording = false;
};

function highlightSentenceOnPage(sentenceIdx) {
  clearHighlightLine();
  if (audioState.mode !== "read-aloud" || sentenceIdx < 0) return;
  const target = document.querySelector(
    `#reader-page-left .sentence[data-sentence-idx="${sentenceIdx}"], #reader-page-right .sentence[data-sentence-idx="${sentenceIdx}"]`
  );
  if (target) {
    target.classList.add("reading-now");
    target.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function clearHighlightLine() {
  document.querySelectorAll(".sentence.reading-now").forEach((n) => {
    n.classList.remove("reading-now");
  });
}

function playB64Audio(b64, { volume = 1 } = {}) {
  return new Promise((resolve, reject) => {
    if (!b64) {
      resolve();
      return;
    }
    const audio = new Audio(`data:audio/mp3;base64,${b64}`);
    audio.volume = volume;
    audioState.player = audio;
    audio.onended = () => resolve();
    audio.onerror = (err) => reject(err);
    audio.play().catch(reject);
  });
}

/* Play audio queue sequentially with live highlight & auto chapter-flip! */
async function playFromIndex(startIdx) {
  if (!audioState.segments.length) return;
  audioState.isPlaying = true;
  audioState.activeIdx = startIdx;
  refreshListenPane();

  for (let i = startIdx; i < audioState.segments.length; i += 1) {
    if (!audioState.isPlaying || audioState.isInterrupting) return;
    audioState.activeIdx = i;
    const seg = audioState.segments[i];
    highlightSentenceOnPage(i);
    refreshListenPane();

    try {
      await playB64Audio(seg.audio_b64, { volume: audioState.isDucked ? 0.14 : 1 });
    } catch {
      audioState.statusNote = "tap play to unlock browser audio";
      break;
    }
  }

  if (audioState.isPlaying && !audioState.isInterrupting) {
    clearHighlightLine();
    audioState.isPlaying = false;
    audioState.statusNote = "finished this page";
    refreshListenPane();

    // Gentle auto page-flip to the next chapter if available!
    if (
      readerState.book &&
      readerState.chapterIdx < readerState.book.chapters.length - 1
    ) {
      setTimeout(() => {
        if (!readerState.isOpen) return;
        triggerFlipAnimation("next");
        readerState.chapterIdx += 1;
        audioState.segments = [];
        audioState.activeIdx = -1;
        renderReader();
        showToast("flipped to the next chapter");
      }, 650);
    }
  }
}

/* --------------------------------------------------------------------------
   Load Audio from Backend (Read Aloud OR Discuss This Page)
   -------------------------------------------------------------------------- */
async function generateAndPlay(mode) {
  const book = readerState.book;
  const ch = currentChapter();
  if (!book || !ch) return;

  stopPlayback();
  audioState.mode = mode;
  audioState.isLoading = true;
  audioState.loadedLanguage = audioState.language;
  audioState.statusNote =
    mode === "read-aloud"
      ? "warming up narrator voice..."
      : "gathering meera & kabir...";
  refreshListenPane();

  try {
    if (mode === "read-aloud") {
      const res = await fetch("/api/show/read-aloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          book_id: book.id,
          chapter_id: ch.id,
          language: audioState.language,
          include_audio: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "read aloud failed");
      audioState.segments = (data.segments || []).map((s) => ({
        index: s.index,
        speaker: "narrator",
        text: s.spoken_text || s.original_text,
        audio_b64: s.audio_b64,
      }));
    } else {
      const res = await fetch("/api/show/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          book_id: book.id,
          chapter_id: ch.id,
          language: audioState.language,
          style: "debate",
          include_audio: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "discussion failed");
      audioState.segments = (data.turns || []).map((t) => ({
        index: t.index,
        speaker: t.speaker || t.role,
        text: t.text,
        audio_b64: t.audio_b64,
      }));
    }
    audioState.statusNote = "";
    audioState.isLoading = false;
    await playFromIndex(0);
  } catch (err) {
    audioState.isLoading = false;
    audioState.statusNote = err.message || "could not start audio";
    refreshListenPane();
    showToast(audioState.statusNote);
  }
}

/* --------------------------------------------------------------------------
   Interrupt / Barge-In -> Saaras v4 -> Auto-Mirror 105B -> Bulbul v4 Flash
   -------------------------------------------------------------------------- */
async function sendInterruption({ audioBlob = null, questionText = "" }) {
  const book = readerState.book;
  const ch = currentChapter();
  if (!book || !ch) return;

  const resumeIdx = Math.max(0, audioState.activeIdx);
  const currentLine = audioState.segments[resumeIdx]?.text || ch.content.slice(0, 180);
  const wasPlaying = audioState.isPlaying || audioState.isDucked;

  stopPlayback({ keepPosition: true });
  audioState.isInterrupting = true;
  audioState.statusNote = "listening & thinking in your language...";
  refreshListenPane();

  const fd = new FormData();
  fd.append("book_id", book.id);
  fd.append("chapter_id", ch.id);
  fd.append("language", "auto"); // Zero-toggle auto-mirroring!
  fd.append("interrupted_line", currentLine);
  if (questionText) fd.append("question_text", questionText);
  if (audioBlob) fd.append("audio", audioBlob, "interrupt.webm");

  try {
    const res = await fetch("/api/show/interrupt", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "could not answer");

    audioState.interruptHistory.unshift({
      question: data.question_transcript,
      reply: data.reply_text,
      lang: data.mirrored_language || "auto",
      speaker: data.speaker || "meera",
    });
    audioState.statusNote = `${data.speaker} replies (${data.mirrored_language})`;
    refreshListenPane();

    await playB64Audio(data.reply_audio_b64, { volume: 1 });
    audioState.isInterrupting = false;
    audioState.isDucked = false;
    audioState.statusNote = "";

    // Smoothly resume right where the listener interrupted!
    if (wasPlaying && audioState.segments.length) {
      playFromIndex(resumeIdx);
    } else {
      refreshListenPane();
    }
  } catch (err) {
    audioState.isInterrupting = false;
    audioState.isDucked = false;
    audioState.statusNote = err.message || "interruption failed";
    refreshListenPane();
    showToast(audioState.statusNote);
  }
}

/* Manual push-to-ask mic (zero echo, great for laptop speakers & Bluetooth!) */
async function toggleManualAskMic() {
  if (audioState.isManualRecording && audioState.manualRecorder) {
    audioState.manualRecorder.stop();
    return;
  }
  // Duck/pause playback while recording question
  const resumeIdx = audioState.activeIdx;
  const hadAudio = audioState.isPlaying;
  if (hadAudio && audioState.player) {
    audioState.player.pause();
    audioState.isPlaying = false;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const rec = new MediaRecorder(stream);
    audioState.manualRecorder = rec;
    audioState.isManualRecording = true;
    audioState.statusNote = "listening... tap again to send";
    refreshListenPane();

    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      audioState.isManualRecording = false;
      audioState.activeIdx = resumeIdx;
      if (hadAudio) audioState.isDucked = true; // signal resume after reply
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      sendInterruption({ audioBlob: blob });
    };
    rec.start();
  } catch {
    audioState.isManualRecording = false;
    audioState.statusNote = "mic permission needed to ask aloud";
    refreshListenPane();
    showToast(audioState.statusNote);
  }
}

/* Hands-Free Duck-Before-Pause Live Barge-In (for headphones / quiet rooms!) */
async function toggleLiveBargeIn() {
  if (audioState.liveBargeIn) {
    stopBargeInMic();
    audioState.statusNote = "live barge-in off";
    refreshListenPane();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);

    audioState.bargeStream = stream;
    audioState.bargeCtx = ctx;
    audioState.bargeAnalyser = analyser;
    audioState.liveBargeIn = true;
    audioState.statusNote = "live barge-in on — just speak to interrupt (best w/ headphones)";
    refreshListenPane();

    const buf = new Uint8Array(analyser.fftSize);
    const THRESHOLD = 0.085; // Conservative enough to ignore soft room hiss
    const DUCK_HOLD_MS = 450; // Ignore <450ms coughs/sips; commit if user keeps speaking!
    const SILENCE_END_MS = 1150;

    const tick = () => {
      if (!audioState.liveBargeIn || !audioState.bargeAnalyser) return;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();

      // While actively playing, duck softly on voice onset, commit after 450ms!
      if (audioState.isPlaying && !audioState.isInterrupting && !audioState.isCapturingBarge) {
        if (rms > THRESHOLD) {
          if (!audioState.speechStartAt) audioState.speechStartAt = now;
          if (!audioState.isDucked && audioState.player) {
            audioState.isDucked = true;
            audioState.player.volume = 0.14;
          }
          if (now - audioState.speechStartAt >= DUCK_HOLD_MS) {
            startBargeCapture(stream);
          }
        } else {
          // Was just a brief cough/click (<450ms) -> smoothly restore volume!
          audioState.speechStartAt = null;
          if (audioState.isDucked && audioState.player) {
            audioState.isDucked = false;
            audioState.player.volume = 1;
          }
        }
      } else if (audioState.isCapturingBarge) {
        if (rms > THRESHOLD * 0.75) {
          audioState.silenceStartAt = null;
        } else if (!audioState.silenceStartAt) {
          audioState.silenceStartAt = now;
        } else if (now - audioState.silenceStartAt >= SILENCE_END_MS) {
          if (audioState.bargeRecorder && audioState.bargeRecorder.state === "recording") {
            audioState.bargeRecorder.stop();
          }
        }
      }

      audioState.bargeRaf = requestAnimationFrame(tick);
    };
    audioState.bargeRaf = requestAnimationFrame(tick);
  } catch {
    stopBargeInMic();
    showToast("mic permission needed for live barge-in");
    refreshListenPane();
  }
}

function startBargeCapture(stream) {
  audioState.isCapturingBarge = true;
  audioState.silenceStartAt = null;
  if (audioState.player) audioState.player.pause();
  audioState.statusNote = "hearing you... keep talking";
  refreshListenPane();

  const chunks = [];
  const rec = new MediaRecorder(stream);
  audioState.bargeRecorder = rec;
  rec.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  rec.onstop = () => {
    audioState.isCapturingBarge = false;
    audioState.speechStartAt = null;
    const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
    sendInterruption({ audioBlob: blob });
  };
  rec.start();
}

/* --------------------------------------------------------------------------
   Render the Book-Native Listen Pane (called by reader.js)
   -------------------------------------------------------------------------- */
function refreshListenPane() {
  if (readerState.isOpen && readerState.tab === "listen") {
    const right = document.getElementById("reader-page-right");
    if (right) window.renderListenPane(right);
  }
}

window.renderListenPane = function renderListenPane(container) {
  const langs = state.languages || [{ code: "hinglish", label: "Hinglish", native_label: "Hinglish" }];
  const currentLang = langs.find((l) => l.code === audioState.language) || langs[0];
  const loadedLangObj = langs.find((l) => l.code === audioState.loadedLanguage);
  const langMismatch =
    audioState.segments.length > 0 &&
    audioState.loadedLanguage &&
    audioState.loadedLanguage !== audioState.language;
  const readAloudLabel = langMismatch
    ? `switch to ${currentLang.label.toLowerCase()}`
    : "read aloud";
  const discussLabel = langMismatch
    ? `discuss in ${currentLang.label.toLowerCase()}`
    : "discuss page";
  const langGridHtml = langs
    .map(
      (l) => `
      <button
        type="button"
        class="lang-option ${audioState.language === l.code ? "active" : ""}"
        data-pick-lang="${escapeHtml(l.code)}"
        role="option"
        aria-selected="${audioState.language === l.code}"
      >
        <span class="lo-native">${escapeHtml(l.native_label)}</span>
        <span class="lo-label">${escapeHtml(l.label)}</span>
      </button>`
    )
    .join("");

  const activeSeg = audioState.segments[audioState.activeIdx];
  const waveHtml =
    audioState.isPlaying || audioState.isManualRecording || audioState.isCapturingBarge
      ? `<span class="mini-wave" aria-hidden="true"><i></i><i></i><i></i></span>`
      : "";

  const nowBoxHtml = audioState.isLoading
    ? `<div class="listen-now">${waveHtml}<span>${escapeHtml(audioState.statusNote || "loading voices...")}</span></div>`
    : activeSeg
      ? `<div class="listen-now">
          <div class="ln-top">
            <span>${waveHtml} ${escapeHtml(activeSeg.speaker)}${
              loadedLangObj ? ` · ${escapeHtml(loadedLangObj.label.toLowerCase())}` : ""
            }</span>
            <span>${audioState.activeIdx + 1} / ${audioState.segments.length}</span>
          </div>
          <p>${escapeHtml(activeSeg.text)}</p>
        </div>`
      : audioState.statusNote
        ? `<div class="listen-status">${escapeHtml(audioState.statusNote)}</div>`
        : "";

  const transcriptHtml = audioState.segments.length
    ? `<div class="script-list">
        ${audioState.segments
          .map(
            (s, i) => `
          <button type="button" class="script-line ${i === audioState.activeIdx ? "active" : ""}" data-jump-idx="${i}">
            <small>${escapeHtml(s.speaker)}</small>
            <span>${escapeHtml(s.text)}</span>
          </button>`
          )
          .join("")}
      </div>`
    : "";

  const interruptsHtml = audioState.interruptHistory
    .slice(0, 2)
    .map(
      (item) => `
      <div class="margin-sticky" style="margin-bottom:0.65rem">
        <p class="mn-label">interrupted · mirrored ${escapeHtml(item.lang)}</p>
        <p class="mn-quote">“${escapeHtml(item.question)}”</p>
        <p class="mn-body">${escapeHtml(item.reply)}</p>
      </div>`
    )
    .join("");

  container.innerHTML = `
    <div class="running-head">
      <span>listen &amp; interrupt</span>
      <span>bulbul v4</span>
    </div>

    <div class="listen-controls">
      <div class="lang-picker-wrap">
        <span class="lang-picker-label">voice</span>
        <button
          type="button"
          class="lang-trigger ${audioState.langMenuOpen ? "open" : ""}"
          id="lang-trigger"
          aria-haspopup="listbox"
          aria-expanded="${audioState.langMenuOpen}"
        >
          <span class="lt-native">${escapeHtml(currentLang.native_label)}</span>
          <span class="lt-label">${escapeHtml(currentLang.label)}</span>
          <svg class="lt-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 9l6 6 6-6"/>
          </svg>
        </button>

        <div class="lang-popover ${audioState.langMenuOpen ? "open" : ""}" id="lang-popover" role="listbox">
          ${langGridHtml}
        </div>
      </div>

      <div class="listen-mode-btns">
        <button type="button" class="nb-save-btn listen-cta" id="btn-read-aloud" ${
          audioState.isLoading ? "disabled" : ""
        }>
          ${escapeHtml(readAloudLabel)}
        </button>
        <button type="button" class="nb-mic-btn listen-cta" id="btn-discuss" ${
          audioState.isLoading ? "disabled" : ""
        }>
          ${escapeHtml(discussLabel)}
        </button>
        ${
          audioState.segments.length
            ? `<button type="button" class="nb-mic-btn" id="btn-play-pause">${
                audioState.isPlaying ? "pause" : "resume"
              }</button>`
            : ""
        }
      </div>
    </div>

    ${nowBoxHtml}

    <div class="barge-box">
      <div class="nb-actions" style="flex-wrap:wrap">
        <button type="button" class="nb-mic-btn ${
          audioState.isManualRecording ? "recording" : ""
        }" id="btn-tap-ask">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          </svg>
          <span>${audioState.isManualRecording ? "send question" : "ask aloud"}</span>
        </button>

        <button type="button" class="barge-toggle ${
          audioState.liveBargeIn ? "on" : ""
        }" id="btn-live-barge">
          <span class="barge-dot"></span>
          <span>${audioState.liveBargeIn ? "live barge-in: on" : "live barge-in"}</span>
        </button>
      </div>

      <form class="notebook-line" id="typed-interrupt-form" style="margin-top:0.55rem">
        <input class="nb-input" id="typed-interrupt-input" type="text" placeholder="or type in gujlish, hinglish, english..." />
        <button type="submit" class="inline-send">ask</button>
      </form>
    </div>

    ${interruptsHtml}
    ${transcriptHtml}
  `;

  document.getElementById("lang-trigger").addEventListener("click", (e) => {
    e.stopPropagation();
    audioState.langMenuOpen = !audioState.langMenuOpen;
    refreshListenPane();
  });
  container.querySelectorAll("[data-pick-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      audioState.language = btn.dataset.pickLang;
      audioState.langMenuOpen = false;
      refreshListenPane();
    });
  });
  document.getElementById("btn-read-aloud").addEventListener("click", () => generateAndPlay("read-aloud"));
  document.getElementById("btn-discuss").addEventListener("click", () => generateAndPlay("debate"));

  const pp = document.getElementById("btn-play-pause");
  if (pp) {
    pp.addEventListener("click", () => {
      if (audioState.isPlaying) {
        stopPlayback({ keepPosition: true });
        refreshListenPane();
      } else {
        playFromIndex(Math.max(0, audioState.activeIdx));
      }
    });
  }

  document.getElementById("btn-tap-ask").addEventListener("click", toggleManualAskMic);
  document.getElementById("btn-live-barge").addEventListener("click", toggleLiveBargeIn);
  document.getElementById("typed-interrupt-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("typed-interrupt-input").value.trim();
    if (!val) return;
    document.getElementById("typed-interrupt-input").value = "";
    sendInterruption({ questionText: val });
  });

  container.querySelectorAll("[data-jump-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      stopPlayback({ keepPosition: true });
      playFromIndex(Number(btn.dataset.jumpIdx));
    });
  });
};

// Close custom paper language menu when clicking anywhere outside
document.addEventListener("click", (e) => {
  if (!audioState.langMenuOpen) return;
  if (!e.target.closest(".lang-picker-wrap")) {
    audioState.langMenuOpen = false;
    refreshListenPane();
  }
});
