/* ==========================================================================
   Kitaabie — Feynman Recall Page, Sarvam Prism Ink Stamp & Voice Bookmark
   Step 5: Teach it back out loud -> Prism stamps the page -> Ink blooms back!
   ========================================================================== */

const recallState = {
  isRecording: false,
  isGrading: false,
  recorder: null,
  result: null, // Latest evaluation response for the active chapter
  lastChapterId: null,
  feedbackPlayer: null,
};

const VERDICT_META = {
  nailed_it: { label: "NAILED IT", cls: "sage" },
  partial: { label: "PARTIAL", cls: "amber" },
  missed: { label: "MISSED", cls: "rose" },
  misconception: { label: "CHECK THIS", cls: "rose" },
};

function stopRecallFeedbackAudio() {
  if (recallState.feedbackPlayer) {
    try {
      recallState.feedbackPlayer.pause();
    } catch {
      // ignore
    }
    recallState.feedbackPlayer = null;
  }
}

function playFeedbackAudio(b64) {
  stopRecallFeedbackAudio();
  if (!b64) return;
  try {
    const audio = new Audio(`data:audio/mp3;base64,${b64}`);
    recallState.feedbackPlayer = audio;
    audio.play().catch(() => {});
  } catch {
    // ignore autoplay errors gracefully
  }
}

/* Visually bloom the left page's Fading Ink back to crisp rich espresso! */
function bloomLeftPageInk(newRetention, newStatus) {
  const prose = document.querySelector("#reader-page-left .prose-body");
  if (prose) {
    const inkVal = (0.44 + (Math.max(15, Math.min(100, newRetention)) / 100) * 0.56).toFixed(2);
    prose.classList.remove("ink-bloom");
    void prose.offsetWidth;
    prose.style.setProperty("--chapter-ink", inkVal);
    prose.classList.add("ink-bloom");
  }
  const pill = document.querySelector("#reader-page-left .ink-pill");
  if (pill) {
    pill.innerHTML = `
      <span class="ink-dot ${escapeHtml(newStatus || "fresh")}"></span>
      <span>${newRetention}% ink</span>
    `;
  }
}

/* Submit spoken audio OR typed teach-back to Saaras v4 -> Sarvam Prism -> 105B -> Bulbul */
async function submitRecall({ audioBlob = null, explanationText = "" }) {
  const book = readerState.book;
  const ch = currentChapter();
  if (!book || !ch) return;

  recallState.isGrading = true;
  recallState.lastChapterId = ch.id;
  refreshRecallPane();

  const fd = new FormData();
  fd.append("book_id", book.id);
  fd.append("chapter_id", ch.id);
  fd.append("language", "auto"); // Zero-toggle auto-mirroring!
  if (explanationText) fd.append("explanation_text", explanationText);
  if (audioBlob) fd.append("audio", audioBlob, "recall_answer.webm");

  try {
    const res = await fetch("/api/recall/evaluate", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "could not evaluate recall");

    recallState.result = { ...data, justStamped: true };

    // Update active chapter state immediately so left page ink blooms back!
    if (data.chapter) {
      ch.retention = data.chapter.retention;
      ch.status = data.chapter.status;
      ch.next_review_at = data.chapter.next_review_at;
      if (data.voice_bookmark_url) {
        ch.voice_bookmark = {
          url: data.voice_bookmark_url,
          transcript: data.transcript,
        };
      }
    }
    book.retention = data.book_retention ?? book.retention;

    // Tactile ink-restore celebration (rubber stamp thud + haptics + wax seal chime)!
    bloomLeftPageInk(ch.retention, ch.status);
    if (typeof window.playStampThud === "function") window.playStampThud();
    if (typeof window.kitaabieHaptic === "function") window.kitaabieHaptic([18, 40, 28]);
    if (data.verdict === "nailed_it" && typeof window.playSealChime === "function") {
      setTimeout(() => window.playSealChime(), 260);
    }
    setTimeout(() => playFeedbackAudio(data.feedback_audio_b64), 320);
    refreshRecallPane();

    // Refresh shelf data quietly so retention pips & Today's Wax Seal update live!
    if (typeof loadLibrary === "function") {
      loadLibrary().catch(() => {});
    }

    showToast(
      data.verdict === "nailed_it"
        ? `ink restored to ${ch.retention}% · wax seal earned`
        : `stamped · next recall in ${data.next_review_days}d`
    );
  } catch (err) {
    showToast(err.message || "could not check recall");
  } finally {
    recallState.isGrading = false;
    refreshRecallPane();
  }
}

async function toggleRecallMic() {
  if (recallState.isRecording && recallState.recorder) {
    recallState.recorder.stop();
    return;
  }
  stopRecallFeedbackAudio();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const rec = new MediaRecorder(stream);
    recallState.recorder = rec;
    recallState.isRecording = true;
    refreshRecallPane();

    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      recallState.isRecording = false;
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      submitRecall({ audioBlob: blob });
    };
    rec.start();
  } catch {
    recallState.isRecording = false;
    refreshRecallPane();
    showToast("mic permission needed for spoken recall");
  }
}

function refreshRecallPane() {
  if (readerState.isOpen && readerState.tab === "recall") {
    const right = document.getElementById("reader-page-right");
    if (right) window.renderRecallPane(right);
  }
}

window.stopKitaabieRecall = function stopKitaabieRecall() {
  stopRecallFeedbackAudio();
  if (recallState.isRecording && recallState.recorder) {
    try {
      recallState.recorder.stop();
    } catch {
      // ignore
    }
  }
  recallState.isRecording = false;
};

window.renderRecallPane = function renderRecallPane(container) {
  const ch = currentChapter();
  if (!ch) return;

  // Reset stamp if the reader flipped to a different chapter
  if (recallState.lastChapterId && recallState.lastChapterId !== ch.id) {
    recallState.result = null;
    recallState.lastChapterId = ch.id;
  }

  const res = recallState.result;
  const ret = ch.retention ?? 50;

  let resultHtml = "";
  if (recallState.isGrading) {
    resultHtml = `
      <div class="recall-grading">
        <span class="mini-wave" aria-hidden="true"><i></i><i></i><i></i></span>
        <span>sarvam prism is reading your explanation...</span>
      </div>`;
  } else if (res) {
    const meta = VERDICT_META[res.verdict] || VERDICT_META.partial;
    const probs = res.probabilities || {};
    const probRows = ["nailed_it", "partial", "missed", "misconception"]
      .filter((k) => probs[k] !== undefined)
      .map((k) => {
        const pct = Math.round((probs[k] || 0) * 100);
        return `
          <div class="prob-item">
            <span>${k.replace("_", " ")}</span>
            <div class="prob-track"><i style="width:${pct}%"></i></div>
            <em>${pct}%</em>
          </div>`;
      })
      .join("");

    const bmFlower =
      typeof window.getSelectedFlower === "function"
        ? window.getSelectedFlower()
        : { file: "/assets/flowers/forget-me-not.png", name: "flower" };
    const bookmarkUrl = res.voice_bookmark_url || ch.voice_bookmark?.url;
    const bookmarkHtml = bookmarkUrl
      ? `
        <div class="bookmark-player" style="margin-top:0.65rem">
          <img src="${bmFlower.file}" alt="${escapeHtml(bmFlower.name)}" class="bookmark-flower-mini" />
          <div class="bookmark-player-inner">
            <small>saved — your own voice bookmark</small>
            <audio controls src="${escapeHtml(bookmarkUrl)}"></audio>
          </div>
        </div>`
      : "";

    resultHtml = `
      <div class="prism-result">
        <div class="stamp-row">
          <div class="ink-stamp ${meta.cls} ${res.justStamped ? "stamp-press" : ""}">
            <strong>${meta.label}</strong>
            <span>${res.score}% · prism</span>
          </div>
          <div class="stamp-meta">
            <div>next check in <b>${res.next_review_days} ${res.next_review_days === 1 ? "day" : "days"}</b></div>
            <div>mirrored: <b>${escapeHtml(res.mirrored_language || "auto")}</b></div>
            ${res.used_example ? `<div class="bonus-tag">+ analogy bonus</div>` : ""}
          </div>
        </div>

        <p class="recall-feedback">${escapeHtml(res.feedback)}</p>
        ${
          res.feedback_audio_b64
            ? `<button type="button" class="nb-mic-btn" id="replay-coach-btn" style="margin-bottom:0.55rem">replay coach voice</button>`
            : ""
        }
        ${probRows ? `<div class="prob-grid">${probRows}</div>` : ""}
        ${bookmarkHtml}
      </div>
    `;
    // Animate stamp only once on arrival
    res.justStamped = false;
  }

  const bmFlowerIdle =
    typeof window.getSelectedFlower === "function"
      ? window.getSelectedFlower()
      : { file: "/assets/flowers/forget-me-not.png", name: "flower" };
  const savedBmOnly =
    !res && ch.voice_bookmark?.url
      ? `
        <div class="bookmark-player" style="margin-top:0.7rem">
          <img src="${bmFlowerIdle.file}" alt="${escapeHtml(bmFlowerIdle.name)}" class="bookmark-flower-mini" />
          <div class="bookmark-player-inner">
            <small>your last voice bookmark</small>
            <audio controls src="${escapeHtml(ch.voice_bookmark.url)}"></audio>
          </div>
        </div>`
      : "";

  container.innerHTML = `
    <div class="running-head">
      <span>remember it</span>
      <span>${ret}% ink</span>
    </div>

    <p class="recall-prompt">
      ${escapeHtml(ch.feynman_prompt || "Explain the big idea from this chapter as if teaching a friend over chai.")}
    </p>
    <p class="recall-hint">speak or write in hinglish, gujlish, tamil, english — zero toggle needed.</p>

    <div class="recall-mic-wrap">
      <button
        type="button"
        class="recall-mic-btn ${recallState.isRecording ? "recording" : ""}"
        id="recall-mic-btn"
        ${recallState.isGrading ? "disabled" : ""}
        aria-label="${recallState.isRecording ? "Stop and grade recall" : "Speak your explanation"}"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          <line x1="12" y1="19" x2="12" y2="23"/>
        </svg>
        <span>${recallState.isRecording ? "stop & stamp" : "teach it back"}</span>
      </button>
    </div>

    <form class="notebook-line" id="recall-text-form" style="margin-bottom:0.85rem">
      <input
        class="nb-input"
        id="recall-text-input"
        type="text"
        placeholder="or type your explanation here..."
        ${recallState.isGrading ? "disabled" : ""}
      />
      <button type="submit" class="inline-send" ${recallState.isGrading ? "disabled" : ""}>check</button>
    </form>

    ${resultHtml}
    ${savedBmOnly}
  `;

  document.getElementById("recall-mic-btn").addEventListener("click", toggleRecallMic);
  document.getElementById("recall-text-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("recall-text-input");
    const val = input.value.trim();
    if (!val) return;
    input.value = "";
    submitRecall({ explanationText: val });
  });

  const replayBtn = document.getElementById("replay-coach-btn");
  if (replayBtn && res?.feedback_audio_b64) {
    replayBtn.addEventListener("click", () => playFeedbackAudio(res.feedback_audio_b64));
  }
};
