/* ==========================================================================
   Kitaabie — Physical Open-Book Reader Controller (Redesigned!)
   1. Seamless pull-from-shelf flight -> front cover swings open!
   2. Realistic folded dog-ear corner curls + diagonal page peel + flip sound
   3. Classic Lora book typography + Fading Ink + zero scrollbars
   4. Tap any sentence -> Sarvam margin explanation (auto-mirrored!)
   5. Minimal lined-notebook Dictate voice margin notes
   ========================================================================== */

const readerState = {
  isOpen: false,
  book: null,
  chapterIdx: 0,
  spreadIdx: 0, // Sub-spread inside a long chapter (0 -> pp.1-2, 1 -> pp.3-4, etc.)
  tab: "read", // "read" (true 2-page spill!) | "notes" | "listen" | "recall"
  mobileSide: "left",
  tocTab: "chapters", // "chapters" | "bookmarks"
  soundMuted: localStorage.getItem("kitaabie-flip-muted") === "1",
  selectedSentence: null,
  marginExplain: null,
  explainSide: "right", // Opposite side of the tapped sentence ("left" | "right")
  explainLoading: false,
  recorder: null,
  isRecordingNote: false,
  audioCtx: null,
  touchStartX: null,
};

/* Crisp synthesized Web Audio paper-flip sound (zero MP3 files!) */
function playPageFlipSound() {
  if (readerState.soundMuted) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!readerState.audioCtx) readerState.audioCtx = new Ctx();
    const ctx = readerState.audioCtx;
    if (ctx.state === "suspended") ctx.resume();

    const duration = 0.28;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i += 1) {
      const t = i / bufferSize;
      const env = Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - t * 0.3);
      data[i] = (Math.random() * 2 - 1) * env * 0.42;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1750, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(560, ctx.currentTime + duration);
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch {
    // Ignored gracefully when browser blocks audio.
  }
}

function splitSentencesClient(text) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function triggerFlipAnimation(direction = "next") {
  const sheet = document.getElementById("flip-sheet");
  if (!sheet) return;
  sheet.classList.remove("flip-next", "flip-prev");
  void sheet.offsetWidth;
  sheet.classList.add(direction === "prev" ? "flip-prev" : "flip-next");
  playPageFlipSound();
  if (typeof window.kitaabieHaptic === "function") window.kitaabieHaptic(10);
}

function currentChapter() {
  if (!readerState.book?.chapters?.length) return null;
  return readerState.book.chapters[readerState.chapterIdx] || readerState.book.chapters[0];
}

function getBookAccentColor(book) {
  const idx = (state.library?.books || []).findIndex((b) => b.id === book.id);
  const s = getSpineStyle(book, Math.max(0, idx));
  return s.bg;
}

/* Split ANY chapter (short 5-line sample OR huge uploaded PDF!) into crisp real-book pages */
function paginateSentences(sentences, wordsPerPage = 115) {
  if (sentences.length <= 2) {
    return [sentences];
  }
  const totalWords = sentences.reduce(
    (sum, s) => sum + s.split(/\s+/).filter(Boolean).length,
    0
  );
  // Short chapters split evenly across one 2-page spread so both pages feel balanced.
  if (totalWords <= wordsPerPage * 1.45) {
    const totalLen = sentences.reduce((sum, s) => sum + s.length, 0);
    const target = totalLen * 0.52;
    let running = 0;
    let splitIdx = 1;
    for (let i = 0; i < sentences.length - 1; i += 1) {
      running += sentences[i].length;
      splitIdx = i + 1;
      if (running >= target) break;
    }
    return [sentences.slice(0, splitIdx), sentences.slice(splitIdx)];
  }
  // Long chapters/PDFs paginate naturally into ~115-word printed pages!
  const pages = [];
  let bucket = [];
  let bucketWords = 0;
  for (const s of sentences) {
    const w = s.split(/\s+/).filter(Boolean).length;
    if (bucket.length > 0 && bucketWords + w > wordsPerPage) {
      pages.push(bucket);
      bucket = [];
      bucketWords = 0;
    }
    bucket.push(s);
    bucketWords += w;
  }
  if (bucket.length > 0) pages.push(bucket);
  return pages;
}

function getCurrentChapterSpreadCount() {
  const ch = currentChapter();
  if (!ch) return 1;
  const pages = paginateSentences(splitSentencesClient(ch.content));
  return Math.max(1, Math.ceil(pages.length / 2));
}

/* --------------------------------------------------------------------------
   Render Both Pages
   -------------------------------------------------------------------------- */
function renderReader() {
  const book = readerState.book;
  const ch = currentChapter();
  if (!book || !ch) return;

  const coverColor = getBookAccentColor(book);
  const shell = document.getElementById("book-shell");
  shell.style.setProperty("--cover-color", coverColor);
  document.getElementById("flying-cover").style.setProperty("--cover-color", coverColor);
  document.getElementById("cover-hinge-face").style.setProperty("--cover-color", coverColor);
  document.getElementById("hinge-title").textContent = book.title;
  document.getElementById("hinge-author").textContent = book.author;

  // Sound toggle label
  const muteBtn = document.getElementById("reader-mute-btn");
  muteBtn.setAttribute("aria-pressed", String(readerState.soundMuted));
  muteBtn.innerHTML = readerState.soundMuted
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg><span>sound off</span>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg><span>flip sound</span>`;

  // Sync side index tabs & mobile switcher
  document.querySelectorAll(".index-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === readerState.tab);
  });
  const spread = document.getElementById("book-spread");
  spread.dataset.mobileSide = readerState.mobileSide;
  document.querySelectorAll(".side-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.side === readerState.mobileSide);
  });

  // Paginate the chapter into real printed pages (scales cleanly to huge PDFs!).
  const ret = ch.retention ?? 50;
  const st = ch.status || "due";
  const inkVal = (0.44 + (Math.max(15, Math.min(100, ret)) / 100) * 0.56).toFixed(2);
  const allSentences = splitSentencesClient(ch.content);
  const isReadMode = readerState.tab === "read";
  const pages = paginateSentences(allSentences);
  const spreadCount = Math.max(1, Math.ceil(pages.length / 2));
  if (readerState.spreadIdx >= spreadCount) readerState.spreadIdx = spreadCount - 1;
  if (readerState.spreadIdx < 0) readerState.spreadIdx = 0;

  const isLastSpreadOfChapter = readerState.spreadIdx === spreadCount - 1;
  const leftSentences = isReadMode ? (pages[readerState.spreadIdx * 2] || []) : allSentences;
  const rightSentences = isReadMode ? (pages[readerState.spreadIdx * 2 + 1] || []) : [];
  const leftOffset = isReadMode
    ? pages.slice(0, readerState.spreadIdx * 2).reduce((sum, p) => sum + p.length, 0)
    : 0;
  const rightOffset = leftOffset + leftSentences.length;

  // Running book page numbers across previous chapters too!
  let pagesBeforeChapter = 0;
  for (let i = 0; i < readerState.chapterIdx; i += 1) {
    const prevPages = paginateSentences(splitSentencesClient(book.chapters[i].content));
    pagesBeforeChapter += Math.max(2, Math.ceil(prevPages.length / 2) * 2);
  }
  const leftPageNum = pagesBeforeChapter + readerState.spreadIdx * 2 + 1;
  const rightPageNum = leftPageNum + 1;

  const renderSentenceSpans = (arr, startOffset = 0) =>
    arr
      .map((line, i) => {
        const sel = readerState.selectedSentence === line ? "selected" : "";
        return `<span class="sentence ${sel}" data-sentence-idx="${startOffset + i}">${escapeHtml(line)}</span> `;
      })
      .join("");

  const showHeading = readerState.spreadIdx === 0;
  document.getElementById("reader-page-left").innerHTML = `
    <div class="running-head">
      <span>${escapeHtml(book.title)} · ch. ${ch.number}</span>
      <span class="ink-pill">
        <span class="ink-dot ${escapeHtml(st)}"></span>
        <span>${ret}% ink</span>
      </span>
    </div>
    ${
      showHeading
        ? `<h2 class="chapter-title">${escapeHtml(ch.title)}</h2>
           <p class="chapter-tip">tap any line to explain it softly</p>`
        : ""
    }
    <p class="prose-body ${showHeading ? "" : "continuation-body"}" style="--chapter-ink: ${inkVal}">${renderSentenceSpans(leftSentences, leftOffset)}</p>
    <div class="folio-num">— ${leftPageNum} —</div>
  `;

  document
    .getElementById("reader-page-left")
    .querySelectorAll(".sentence")
    .forEach((span) => {
      span.addEventListener("click", () => {
        const line = allSentences[Number(span.dataset.sentenceIdx)];
        if (line) handleExplainSentence(line, "left");
      });
    });

  renderRightPage(book, ch, {
    rightSentences,
    allSentences,
    startOffset: rightOffset,
    inkVal,
    rightPageNum,
    isLastSpreadOfChapter,
  });

  renderFloatingMarginNote();

  // Render ALL real per-spread bookmark states simultaneously (works across 1000+ pages & chapters!):
  // - Current spread bookmarked -> full flower resting ON TOP of the right margin
  // - Nearest earlier bookmarked spread -> peeking petals behind LEFT top edge (w/ count pip)
  // - Nearest later bookmarked spread -> peeking petals behind RIGHT top edge (w/ count pip)
  const flowerLayer = document.getElementById("flower-bookmarks-layer");
  if (flowerLayer) {
    const chapters = book.chapters || [];
    const bmFlower =
      typeof window.getSelectedFlower === "function"
        ? window.getSelectedFlower()
        : { file: "/assets/flowers/forget-me-not.png", name: "flower" };
    const currentIsBm = isSpreadBookmarked(ch, readerState.spreadIdx);
    const isShowingFull =
      currentIsBm &&
      readerState.tab === "read" &&
      (window.innerWidth >= 820 || readerState.mobileSide === "right");

    const allBms = getAllBookBookmarks(book);
    const earlier = allBms.filter(
      (b) =>
        b.chapterIdx < readerState.chapterIdx ||
        (b.chapterIdx === readerState.chapterIdx && b.spreadIdx < readerState.spreadIdx)
    );
    const later = allBms.filter(
      (b) =>
        b.chapterIdx > readerState.chapterIdx ||
        (b.chapterIdx === readerState.chapterIdx && b.spreadIdx > readerState.spreadIdx)
    );
    const nearestEarlier = earlier.length ? earlier[earlier.length - 1] : null;
    const nearestLater = later.length ? later[0] : null;

    const parts = [];
    if (nearestEarlier) {
      parts.push(`
        <button
          type="button"
          class="peek-flower-btn is-behind-left"
          data-jump-ch="${nearestEarlier.chapterIdx}"
          data-jump-spread="${nearestEarlier.spreadIdx}"
          title="Jump back to bookmark: ${escapeHtml(nearestEarlier.title)} (${earlier.length} earlier)"
          aria-label="Jump back to bookmark"
        >
          <img src="${bmFlower.file}" alt="" />
          ${earlier.length > 1 ? `<span class="bm-count-pip">${earlier.length}</span>` : ""}
        </button>`);
    }
    if (isShowingFull) {
      parts.push(`
        <div class="peek-flower-btn is-on-page" aria-hidden="true">
          <img src="${bmFlower.file}" alt="${escapeHtml(bmFlower.name)} bookmark" />
        </div>`);
    } else if (nearestLater) {
      parts.push(`
        <button
          type="button"
          class="peek-flower-btn is-behind-right"
          data-jump-ch="${nearestLater.chapterIdx}"
          data-jump-spread="${nearestLater.spreadIdx}"
          title="Jump forward to bookmark: ${escapeHtml(nearestLater.title)} (${later.length} ahead)"
          aria-label="Jump forward to bookmark"
        >
          <img src="${bmFlower.file}" alt="" />
          ${later.length > 1 ? `<span class="bm-count-pip">${later.length}</span>` : ""}
        </button>`);
    }

    flowerLayer.innerHTML = parts.join("");
    flowerLayer.querySelectorAll("[data-jump-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetChIdx = Number(btn.dataset.jumpCh);
        const targetSpIdx = Number(btn.dataset.jumpSpread || 0);
        if (Number.isNaN(targetChIdx) || !chapters[targetChIdx]) return;
        const goingForward =
          targetChIdx > readerState.chapterIdx ||
          (targetChIdx === readerState.chapterIdx && targetSpIdx > readerState.spreadIdx);
        triggerFlipAnimation(goingForward ? "next" : "prev");
        readerState.chapterIdx = targetChIdx;
        readerState.spreadIdx = targetSpIdx;
        readerState.tab = "read";
        readerState.mobileSide = "left";
        readerState.selectedSentence = null;
        readerState.marginExplain = null;
        const targetCh = currentChapter();
        if (targetCh && typeof window.saveLastChapter === "function") {
          window.saveLastChapter(readerState.book.id, targetCh.id);
        }
        renderReader();
        document.getElementById("reader-page-left").scrollTop = 0;
        document.getElementById("reader-page-right").scrollTop = 0;
      });
    });
  }

  // Page counter & curl/arrow disabled states (honors multi-spread chapters!)
  const totalCh = book.chapters.length;
  const atStart =
    readerState.chapterIdx === 0 &&
    readerState.spreadIdx === 0 &&
    (window.innerWidth >= 820 || readerState.mobileSide === "left");
  const atEnd =
    readerState.chapterIdx >= totalCh - 1 &&
    readerState.spreadIdx >= spreadCount - 1 &&
    (window.innerWidth >= 820 || readerState.mobileSide === "right");

  const spreadSuffix = spreadCount > 1 ? ` · spread ${readerState.spreadIdx + 1}/${spreadCount}` : "";
  document.getElementById("page-counter").textContent =
    `pp. ${leftPageNum}–${rightPageNum} · chapter ${readerState.chapterIdx + 1} of ${totalCh}${spreadSuffix}`;
  document.getElementById("flip-prev-btn").disabled = atStart;
  document.getElementById("folio-prev").disabled = atStart;
  document.getElementById("flip-next-btn").disabled = atEnd;
  document.getElementById("folio-next").disabled = atEnd;
}

const FLOWER_BOOKMARKS_KEY = "kitaabie-flower-bookmarks";

function getBookmarkKey(ch, spreadIdx = 0) {
  return ch ? `${ch.id}:${spreadIdx}` : "";
}

function loadBookmarkSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FLOWER_BOOKMARKS_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function isSpreadBookmarked(ch, spreadIdx) {
  if (!ch) return false;
  const set = loadBookmarkSet();
  if (set.has(getBookmarkKey(ch, spreadIdx))) return true;
  // Voice bookmarks anchor to spread 0 of their chapter.
  if (spreadIdx === 0 && ch.voice_bookmark && ch.voice_bookmark.url) return true;
  return false;
}

function toggleSpreadBookmark(ch, spreadIdx) {
  if (!ch) return false;
  try {
    const key = getBookmarkKey(ch, spreadIdx);
    const set = loadBookmarkSet();
    let nowSaved;
    if (set.has(key)) {
      set.delete(key);
      nowSaved = false;
    } else {
      set.add(key);
      nowSaved = true;
    }
    localStorage.setItem(FLOWER_BOOKMARKS_KEY, JSON.stringify([...set]));
    return nowSaved;
  } catch {
    return false;
  }
}

/* Flatten EVERY (chapterIdx, spreadIdx) bookmark across the whole book in reading order! */
function getAllBookBookmarks(book) {
  const result = [];
  const chapters = book?.chapters || [];
  chapters.forEach((c, ci) => {
    const sc = Math.max(1, Math.ceil(paginateSentences(splitSentencesClient(c.content)).length / 2));
    for (let si = 0; si < sc; si += 1) {
      if (isSpreadBookmarked(c, si)) {
        result.push({ chapterIdx: ci, spreadIdx: si, title: c.title });
      }
    }
  });
  return result;
}

function renderRightPage(book, ch, ctx = {}) {
  const right = document.getElementById("reader-page-right");
  const hasFlower =
    readerState.tab === "read" && isSpreadBookmarked(ch, readerState.spreadIdx);
  right.classList.toggle("has-pressed-flower", hasFlower);

  // Default "read" mode: seamless continuation of the chapter onto the right page!
  if (readerState.tab === "read") {
    const rightSentences = ctx.rightSentences || [];
    const allSentences = ctx.allSentences || [];
    const startOffset = ctx.startOffset || 0;
    const inkVal = ctx.inkVal || "1";
    const rightPageNum = ctx.rightPageNum || 2;

    const continuedHtml = rightSentences.length
      ? `<p class="prose-body continuation-body" style="--chapter-ink: ${inkVal}">${rightSentences
          .map((line, i) => {
            const sel = readerState.selectedSentence === line ? "selected" : "";
            return `<span class="sentence ${sel}" data-sentence-idx="${startOffset + i}">${escapeHtml(line)}</span> `;
          })
          .join("")}</p>`
      : "";

    const isLastSpread = ctx.isLastSpreadOfChapter !== false;
    const conceptsHtml = isLastSpread
      ? (ch.core_concepts || [])
          .slice(0, 3)
          .map((c) => `<li>${escapeHtml(c)}</li>`)
          .join("")
      : "";

    const bmFlower =
      typeof window.getSelectedFlower === "function"
        ? window.getSelectedFlower()
        : { file: "/assets/flowers/forget-me-not.png", name: "flower" };
    const bookmarkHtml =
      isLastSpread && ch.voice_bookmark?.url
        ? `
        <div class="bookmark-player">
          <img src="${bmFlower.file}" alt="${escapeHtml(bmFlower.name)}" class="bookmark-flower-mini" />
          <div class="bookmark-player-inner">
            <small>your voice bookmark</small>
            <audio controls src="${escapeHtml(ch.voice_bookmark.url)}"></audio>
          </div>
        </div>`
        : "";

    const bookmarked = isSpreadBookmarked(ch, readerState.spreadIdx);

      right.innerHTML = `
      <div class="running-head">
        <span>${escapeHtml(ch.title)}</span>
        <button type="button" class="bm-toggle-btn ${bookmarked ? "saved" : ""}" id="toggle-flower-bm" title="Bookmark or remove bookmark on this page">
          <svg viewBox="0 0 24 24" fill="${bookmarked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
          </svg>
          <span>${bookmarked ? "bookmarked" : "bookmark"}</span>
        </button>
      </div>
      ${continuedHtml}
      ${
        conceptsHtml
          ? `<div class="anchors-box">
              <p class="anchors-label">ideas worth keeping</p>
              <ul class="anchors-list">${conceptsHtml}</ul>
            </div>`
          : ""
      }
      ${bookmarkHtml}
      <div class="folio-num">— ${rightPageNum} —</div>
    `;

    const bmBtn = document.getElementById("toggle-flower-bm");
    if (bmBtn) {
      bmBtn.addEventListener("click", () => {
        const saved = toggleSpreadBookmark(ch, readerState.spreadIdx);
        if (typeof window.kitaabieHaptic === "function") window.kitaabieHaptic(10);
        showToast(
          saved
            ? `bookmarked with ${bmFlower.name}`
            : "bookmark removed"
        );
        renderReader();
      });
    }

    right.querySelectorAll(".sentence").forEach((span) => {
      span.addEventListener("click", () => {
        const line = allSentences[Number(span.dataset.sentenceIdx)];
        if (line) handleExplainSentence(line, "right");
      });
    });
    return;
  }

  if (readerState.tab === "listen") {
    if (typeof window.renderListenPane === "function") {
      window.renderListenPane(right);
    }
    return;
  }

  if (readerState.tab === "recall") {
    if (typeof window.renderRecallPane === "function") {
      window.renderRecallPane(right);
    }
    return;
  }

  const notes = book.margin_notes || [];
  const notesHtml = notes.length
    ? notes
        .map(
          (n) => `
        <div class="ruled-note">
          <div class="ruled-note-head">
            <span>${escapeHtml(n.page || "margin")}</span>
            <span>${escapeHtml(n.source || "note")}</span>
          </div>
          <div>${escapeHtml(n.text)}</div>
        </div>`
        )
        .join("")
    : `<p class="empty-note-hint">your margins are quiet — dictate a thought or jot a line above.</p>`;

  right.innerHTML = `
    <div class="running-head">
      <span>margins &amp; notes</span>
      <span>${notes.length} written</span>
    </div>

    <form class="notebook-form" id="note-form">
      <div class="notebook-line">
        <input class="nb-input nb-page" id="note-page-input" type="text" placeholder="p. 14" />
        <input class="nb-input" id="note-text-input" type="text" placeholder="write a pencil note in the margin..." />
      </div>
      <div class="nb-actions">
        <button type="button" class="nb-mic-btn ${readerState.isRecordingNote ? "recording" : ""}" id="dictate-note-btn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
            <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          </svg>
          <span>${readerState.isRecordingNote ? "stop & save" : "dictate"}</span>
        </button>
        <button type="submit" class="nb-save-btn">jot note</button>
      </div>
    </form>

    <div class="saved-notes">${notesHtml}</div>
  `;

  document.getElementById("note-form").addEventListener("submit", handleTypedNote);
  document.getElementById("dictate-note-btn").addEventListener("click", handleDictateToggle);
}

/* --------------------------------------------------------------------------
   Sarvam Calls: Margin Explain & Dictate Voice Notes
   -------------------------------------------------------------------------- */
function renderFloatingMarginNote() {
  const host = document.getElementById("floating-margin-note");
  if (!host) return;
  if (!readerState.explainLoading && !readerState.marginExplain) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }

  host.dataset.side = readerState.explainSide === "left" ? "left" : "right";
  host.hidden = false;

  const closeIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>`;

  if (readerState.explainLoading) {
    host.innerHTML = `
      <div class="margin-sticky is-floating">
        <div class="mn-head">
          <p class="mn-label">margin note</p>
          <button type="button" class="mn-close" id="dismiss-explain" aria-label="Close margin note">${closeIcon}</button>
        </div>
        <p class="mn-body mn-loading">writing a note in the margin...</p>
      </div>`;
  } else {
    host.innerHTML = `
      <div class="margin-sticky is-floating">
        <div class="mn-head">
          <p class="mn-label">margin note · ${escapeHtml(readerState.marginExplain.lang)}</p>
          <button type="button" class="mn-close" id="dismiss-explain" aria-label="Close margin note">${closeIcon}</button>
        </div>
        <p class="mn-quote">“${escapeHtml(readerState.marginExplain.line)}”</p>
        <p class="mn-body">${escapeHtml(readerState.marginExplain.explanation)}</p>
      </div>`;
  }

  const dismissBtn = document.getElementById("dismiss-explain");
  if (dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      readerState.marginExplain = null;
      readerState.explainLoading = false;
      readerState.selectedSentence = null;
      renderReader();
    });
  }

  // Aim the speech-bubble tail directly at the highlighted excerpt on desktop spreads
  if (window.matchMedia("(min-width: 820px)").matches) {
    requestAnimationFrame(() => {
      const spread = document.getElementById("book-spread");
      const target = document.querySelector("#book-spread .sentence.selected");
      if (!spread || !target || host.hidden) return;
      const spreadRect = spread.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      if (!hostRect.height) return;

      const targetMidY = targetRect.top + targetRect.height / 2;
      const minCenter = spreadRect.top + 52 + hostRect.height / 2;
      const maxCenter = spreadRect.bottom - 52 - hostRect.height / 2;
      const desiredCenter =
        minCenter <= maxCenter
          ? Math.max(minCenter, Math.min(maxCenter, targetMidY))
          : spreadRect.top + spreadRect.height / 2;

      host.style.top = `${Math.round(desiredCenter - spreadRect.top)}px`;
      const newTop = desiredCenter - hostRect.height / 2;
      const rawTailY = targetMidY - newTop;
      const clampedTailY = Math.max(
        24,
        Math.min(hostRect.height - 24, rawTailY)
      );
      host.style.setProperty("--tail-y", `${Math.round(clampedTailY)}px`);
    });
  } else {
    host.style.removeProperty("top");
    host.style.removeProperty("--tail-y");
  }
}

async function handleExplainSentence(line, tappedPage = "left") {
  const ch = currentChapter();
  if (!readerState.book || !ch) return;

  readerState.selectedSentence = line;
  readerState.explainSide = tappedPage === "right" ? "left" : "right";
  readerState.explainLoading = true;
  renderReader();

  try {
    const res = await fetch("/api/page/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        book_id: readerState.book.id,
        chapter_id: ch.id,
        selected_line: line,
        language: "auto",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "could not explain line");
    readerState.marginExplain = {
      line,
      explanation: data.explanation,
      lang: data.mirrored_language || "en-IN",
    };
  } catch (err) {
    showToast(err.message || "could not unpack sentence");
    readerState.marginExplain = null;
  } finally {
    readerState.explainLoading = false;
    renderReader();
  }
}

async function handleTypedNote(e) {
  e.preventDefault();
  const textInput = document.getElementById("note-text-input");
  const pageInput = document.getElementById("note-page-input");
  const text = textInput.value.trim();
  if (!text) return;

  try {
    const res = await fetch("/api/notes/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        book_id: readerState.book.id,
        text,
        page: pageInput.value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "could not save note");
    readerState.book.margin_notes = [
      data.note,
      ...(readerState.book.margin_notes || []),
    ];
    renderReader();
    showToast("jotted into the margin");
  } catch (err) {
    showToast(err.message || "could not save note");
  }
}

async function handleDictateToggle() {
  if (readerState.isRecordingNote && readerState.recorder) {
    readerState.recorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const rec = new MediaRecorder(stream);
    readerState.recorder = rec;
    readerState.isRecordingNote = true;
    renderReader();

    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      readerState.isRecordingNote = false;
      renderReader();
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      const fd = new FormData();
      fd.append("book_id", readerState.book.id);
      const pageVal = document.getElementById("note-page-input")?.value?.trim() || "";
      fd.append("page", pageVal);
      fd.append("audio", blob, "margin_note.webm");

      showToast("formatting with sarvam dictate...");
      try {
        const res = await fetch("/api/notes/dictate", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "dictation failed");
        readerState.book.margin_notes = [
          data.note,
          ...(readerState.book.margin_notes || []),
        ];
        renderReader();
        showToast("voice note saved");
      } catch (err) {
        showToast(err.message || "dictation failed");
      }
    };
    rec.start();
  } catch {
    readerState.isRecordingNote = false;
    renderReader();
    showToast("mic permission needed to dictate notes");
  }
}

/* --------------------------------------------------------------------------
   Navigation & Seamless Pull-From-Shelf Opening Choreography!
   -------------------------------------------------------------------------- */
function flipNext() {
  if (!readerState.book) return;
  const isPhone = window.innerWidth < 820;
  if (isPhone && readerState.mobileSide === "left") {
    triggerFlipAnimation("next");
    readerState.mobileSide = "right";
    renderReader();
    return;
  }
  const spreadCount = getCurrentChapterSpreadCount();
  if (readerState.tab === "read" && readerState.spreadIdx < spreadCount - 1) {
    triggerFlipAnimation("next");
    readerState.spreadIdx += 1;
    readerState.mobileSide = "left";
    readerState.selectedSentence = null;
    readerState.marginExplain = null;
    renderReader();
    document.getElementById("reader-page-left").scrollTop = 0;
    document.getElementById("reader-page-right").scrollTop = 0;
    return;
  }
  if (readerState.chapterIdx < readerState.book.chapters.length - 1) {
    triggerFlipAnimation("next");
    readerState.chapterIdx += 1;
    readerState.spreadIdx = 0;
    readerState.mobileSide = "left";
    readerState.selectedSentence = null;
    readerState.marginExplain = null;
    const nextCh = currentChapter();
    if (nextCh && typeof window.saveLastChapter === "function") {
      window.saveLastChapter(readerState.book.id, nextCh.id);
    }
    renderReader();
  }
}

function flipPrev() {
  if (!readerState.book) return;
  const isPhone = window.innerWidth < 820;
  if (isPhone && readerState.mobileSide === "right") {
    triggerFlipAnimation("prev");
    readerState.mobileSide = "left";
    renderReader();
    return;
  }
  if (readerState.tab === "read" && readerState.spreadIdx > 0) {
    triggerFlipAnimation("prev");
    readerState.spreadIdx -= 1;
    readerState.mobileSide = "left";
    readerState.selectedSentence = null;
    readerState.marginExplain = null;
    renderReader();
    document.getElementById("reader-page-left").scrollTop = 0;
    document.getElementById("reader-page-right").scrollTop = 0;
    return;
  }
  if (readerState.chapterIdx > 0) {
    triggerFlipAnimation("prev");
    readerState.chapterIdx -= 1;
    const prevSpreadCount = getCurrentChapterSpreadCount();
    readerState.spreadIdx = Math.max(0, prevSpreadCount - 1);
    readerState.mobileSide = "left";
    readerState.selectedSentence = null;
    readerState.marginExplain = null;
    const prevCh = currentChapter();
    if (prevCh && typeof window.saveLastChapter === "function") {
      window.saveLastChapter(readerState.book.id, prevCh.id);
    }
    renderReader();
  }
}

function playPullFromShelfAnimation(book, sourceEl) {
  const overlay = document.getElementById("reader-overlay");
  const hinge = document.getElementById("cover-hinge");
  const flying = document.getElementById("flying-book");
  const stage = document.getElementById("book-stage");

  hinge.classList.remove("swing-open");
  overlay.classList.add("open");

  const reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!sourceEl || reduceMotion) {
    void hinge.offsetWidth;
    hinge.classList.add("swing-open");
    playPageFlipSound();
    return;
  }

  const from = sourceEl.getBoundingClientRect();
  const target = stage.getBoundingClientRect();
  const coverW = Math.min(340, target.width * 0.46);
  const coverH = Math.min(480, target.height * 0.92);
  const toLeft = target.left + (target.width - coverW) / 2;
  const toTop = target.top + (target.height - coverH) / 2;

  document.getElementById("flying-title").textContent = book.title;
  document.getElementById("flying-author").textContent = book.author;

  // Hide open book briefly while the closed book flies off the shelf!
  stage.style.opacity = "0";
  flying.style.transition = "none";
  flying.style.opacity = "1";
  flying.style.left = `${from.left}px`;
  flying.style.top = `${from.top}px`;
  flying.style.width = `${from.width}px`;
  flying.style.height = `${from.height}px`;
  flying.style.transform = "rotateY(-62deg) scale(1)";

  void flying.offsetWidth;
  flying.style.transition = "all 0.44s cubic-bezier(0.22, 1, 0.36, 1)";
  flying.style.left = `${toLeft}px`;
  flying.style.top = `${toTop}px`;
  flying.style.width = `${coverW}px`;
  flying.style.height = `${coverH}px`;
  flying.style.transform = "rotateY(0deg) scale(1)";

  setTimeout(() => {
    flying.style.opacity = "0";
    stage.style.transition = "opacity 0.22s ease";
    stage.style.opacity = "1";
    void hinge.offsetWidth;
    hinge.classList.add("swing-open");
    playPageFlipSound();
  }, 420);
}

window.openKitaabieBook = function openKitaabieBook(
  book,
  chapterId = null,
  startTab = "read",
  sourceEl = null
) {
  readerState.book = book;
  const targetChId =
    chapterId ||
    (typeof window.getLastChapter === "function" ? window.getLastChapter(book.id) : null);
  const idx = Math.max(
    0,
    (book.chapters || []).findIndex((c) => c.id === targetChId)
  );
  readerState.chapterIdx = idx;
  readerState.spreadIdx = 0;
  const activeCh = (book.chapters || [])[idx];
  if (activeCh && typeof window.saveLastChapter === "function") {
    window.saveLastChapter(book.id, activeCh.id);
  }
  readerState.tab =
    startTab === "recall" ? "recall" : startTab === "listen" ? "listen" : startTab === "notes" ? "notes" : "read";
  readerState.mobileSide = startTab === "recall" || startTab === "listen" ? "right" : "left";
  readerState.selectedSentence = null;
  readerState.marginExplain = null;
  readerState.isOpen = true;

  renderReader();
  playPullFromShelfAnimation(book, sourceEl);
};

function closeReader() {
  readerState.isOpen = false;
  document.getElementById("reader-overlay").classList.remove("open");
  document.getElementById("cover-hinge").classList.remove("swing-open");
  if (typeof window.stopKitaabieAudio === "function") {
    window.stopKitaabieAudio();
  }
  if (typeof window.stopKitaabieRecall === "function") {
    window.stopKitaabieRecall();
  }
  if (readerState.isRecordingNote && readerState.recorder) {
    readerState.recorder.stop();
  }
}

function renderToc() {
  const book = readerState.book;
  const list = document.getElementById("toc-list");
  if (!book || !list) return;

  document.querySelectorAll(".toc-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tocTab === readerState.tocTab);
  });

  const chapters = book.chapters || [];
  const flower =
    typeof window.getSelectedFlower === "function"
      ? window.getSelectedFlower()
      : { file: "/assets/flowers/forget-me-not.png" };

  if (readerState.tocTab === "bookmarks") {
    const allBms = getAllBookBookmarks(book);
    if (!allBms.length) {
      list.innerHTML = `<p class="toc-empty">no bookmarks yet — tap bookmark on any page to tuck a flower there.</p>`;
      return;
    }
    list.innerHTML = allBms
      .map(
        (b, i) => `
        <button type="button" class="toc-row ${
          b.chapterIdx === readerState.chapterIdx && b.spreadIdx === readerState.spreadIdx ? "active" : ""
        }" data-toc-ch="${b.chapterIdx}" data-toc-sp="${b.spreadIdx}">
          <span class="toc-row-left">
            <span class="toc-num">${i + 1}</span>
            <span class="toc-title">${escapeHtml(b.title)}</span>
          </span>
          <span class="toc-row-right">
            <span>spread ${b.spreadIdx + 1}</span>
            <img class="toc-bm-mark" src="${flower.file}" alt="" />
          </span>
        </button>`
      )
      .join("");
  } else {
    list.innerHTML = chapters
      .map((c, idx) => {
        const ret = c.retention ?? 50;
        const st = c.status || "due";
        const sc = Math.max(1, Math.ceil(paginateSentences(splitSentencesClient(c.content)).length / 2));
        let hasBm = false;
        for (let si = 0; si < sc; si += 1) {
          if (isSpreadBookmarked(c, si)) {
            hasBm = true;
            break;
          }
        }
        return `
          <button type="button" class="toc-row ${idx === readerState.chapterIdx ? "active" : ""}" data-toc-ch="${idx}" data-toc-sp="0">
            <span class="toc-row-left">
              <span class="toc-num">${idx + 1}</span>
              <span class="toc-title">${escapeHtml(c.title)}</span>
            </span>
            <span class="toc-row-right">
              ${hasBm ? `<img class="toc-bm-mark" src="${flower.file}" alt="" />` : ""}
              <span class="ink-dot ${escapeHtml(st)}"></span>
              <span>${ret}%</span>
            </span>
          </button>`;
      })
      .join("");
  }

  list.querySelectorAll("[data-toc-ch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetChIdx = Number(btn.dataset.tocCh);
      const targetSpIdx = Number(btn.dataset.tocSp || 0);
      if (Number.isNaN(targetChIdx) || !chapters[targetChIdx]) return;
      const goingForward =
        targetChIdx > readerState.chapterIdx ||
        (targetChIdx === readerState.chapterIdx && targetSpIdx > readerState.spreadIdx);
      closeToc();
      triggerFlipAnimation(goingForward ? "next" : "prev");
      readerState.chapterIdx = targetChIdx;
      readerState.spreadIdx = targetSpIdx;
      readerState.tab = "read";
      readerState.mobileSide = "left";
      readerState.selectedSentence = null;
      readerState.marginExplain = null;
      const targetCh = currentChapter();
      if (targetCh && typeof window.saveLastChapter === "function") {
        window.saveLastChapter(readerState.book.id, targetCh.id);
      }
      renderReader();
      document.getElementById("reader-page-left").scrollTop = 0;
      document.getElementById("reader-page-right").scrollTop = 0;
    });
  });
}

function openToc(tab = "chapters") {
  readerState.tocTab = tab;
  renderToc();
  document.getElementById("toc-backdrop").hidden = false;
}

function closeToc() {
  const bd = document.getElementById("toc-backdrop");
  if (bd) bd.hidden = true;
}

function initReader() {
  document.getElementById("reader-close-btn").addEventListener("click", closeReader);
  document.getElementById("flip-next-btn").addEventListener("click", flipNext);
  document.getElementById("flip-prev-btn").addEventListener("click", flipPrev);
  document.getElementById("folio-next").addEventListener("click", flipNext);
  document.getElementById("folio-prev").addEventListener("click", flipPrev);

  document.getElementById("reader-toc-btn").addEventListener("click", () => openToc("chapters"));
  document.getElementById("page-counter").addEventListener("click", () => openToc("chapters"));
  document.getElementById("toc-close-btn").addEventListener("click", closeToc);
  document.getElementById("toc-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "toc-backdrop") closeToc();
  });
  document.querySelectorAll(".toc-tab").forEach((t) => {
    t.addEventListener("click", () => {
      readerState.tocTab = t.dataset.tocTab;
      renderToc();
    });
  });

  document.getElementById("reader-mute-btn").addEventListener("click", () => {
    readerState.soundMuted = !readerState.soundMuted;
    localStorage.setItem("kitaabie-flip-muted", readerState.soundMuted ? "1" : "0");
    renderReader();
  });

  document.querySelectorAll(".index-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const nextTab = tab.dataset.tab;
      if (readerState.tab === nextTab) return;
      readerState.tab = nextTab;
      readerState.mobileSide = "right";
      renderReader();
      // Tactile "pop & settle" on the right page — NO page flip for switching tabs!
      const right = document.getElementById("reader-page-right");
      if (right) {
        right.classList.remove("tab-pop");
        void right.offsetWidth;
        right.classList.add("tab-pop");
      }
    });
  });

  document.querySelectorAll(".side-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.side;
      if (target !== readerState.mobileSide) {
        triggerFlipAnimation(target === "right" ? "next" : "prev");
      }
      readerState.mobileSide = target;
      renderReader();
    });
  });

  // Swipe left/right to turn pages
  const spread = document.getElementById("book-spread");
  spread.addEventListener(
    "touchstart",
    (e) => {
      readerState.touchStartX = e.changedTouches[0].clientX;
    },
    { passive: true }
  );
  spread.addEventListener(
    "touchend",
    (e) => {
      if (readerState.touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - readerState.touchStartX;
      readerState.touchStartX = null;
      if (Math.abs(dx) > 62) {
        if (dx < 0) flipNext();
        else flipPrev();
      }
    },
    { passive: true }
  );

  document.addEventListener("keydown", (e) => {
    if (!readerState.isOpen) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    if (e.key === "Escape") {
      const toc = document.getElementById("toc-backdrop");
      if (toc && !toc.hidden) {
        closeToc();
        return;
      }
      if (readerState.marginExplain || readerState.explainLoading) {
        readerState.marginExplain = null;
        readerState.explainLoading = false;
        readerState.selectedSentence = null;
        renderReader();
        return;
      }
      closeReader();
    }
    if (e.key === "ArrowRight") flipNext();
    if (e.key === "ArrowLeft") flipPrev();
  });
}

initReader();
