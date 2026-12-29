/* ==========================================================================
   Kitaabie — Living Pixel Bookshelf (Step 2 Redesigned!)
   Standing colorful spines, playful 3D tip-forward hover, zero SaaS slop.
   ========================================================================== */

const state = {
  languages: [],
  library: null,
  ingestMode: "scan",
  newestBookId: null,
  activeBookId: null,
};

const el = (id) => document.getElementById(id);

/* Joyful curated spine palette (inspired by physical indie bookshops!) */
const SPINE_PALETTE = [
  { bg: "#141A33", ink: "#FAF4E8" }, // Midnight Navy
  { bg: "#FF6B2B", ink: "#1C1410" }, // Tangerine
  { bg: "#FFD43B", ink: "#1E1910" }, // Marigold
  { bg: "#0E7A66", ink: "#F4FFF9" }, // Emerald
  { bg: "#FF2E7E", ink: "#FFF5F9" }, // Hot Berry
  { bg: "#E3B88C", ink: "#241910" }, // Warm Kraft
  { bg: "#6C3BE8", ink: "#F7F3FF" }, // Electric Violet
  { bg: "#C9241B", ink: "#FFF6F0" }, // Poppy Red
  { bg: "#1B9EC2", ink: "#F2FCFF" }, // Cerulean
  { bg: "#495C2B", ink: "#F6F9EE" }, // Moss Olive
  { bg: "#F4B3C2", ink: "#2D1820" }, // Dusty Rose
  { bg: "#F5F0E1", ink: "#1F1A17" }, // Cream Linen
  { bg: "#293F4E", ink: "#F1F7FA" }, // Slate Teal
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/* Guaranteed distinct vibrant spine colors so neighbors never share a color! */
function getSpineStyle(book, index) {
  const seed = hashString(book.id || book.title || String(index));
  // Golden-angle-like stride through SPINE_PALETTE avoids adjacent repeats!
  const colorIdx = (index * 3 + (seed % 2)) % SPINE_PALETTE.length;
  const color = SPINE_PALETTE[colorIdx];
  const width = 32 + (seed % 13); // 32px .. 44px — sleek slim indie-bookshop spines!
  const height = 228 + ((seed >> 3) % 52); // 228px .. 279px
  const tilts = [-0.6, 0, 0.4, 0, -0.4, 0.7, 0];
  const tilt = tilts[index % tilts.length];
  return { ...color, width, height, tilt };
}

/* Live local device clock (updates cleanly every second, honors 12h/24h setting!) */
function updateClockNow() {
  const node = el("clock-display");
  if (!node) return;
  const hour12 = window.kitaabiePrefs ? !window.kitaabiePrefs.clock24 : false;
  node.textContent = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12,
  });
}

function startLocalClock() {
  updateClockNow();
  setInterval(updateClockNow, 1000);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inkFade(retention) {
  const r = Math.max(20, Math.min(100, Number(retention) || 50));
  return (0.48 + (r / 100) * 0.52).toFixed(2);
}

let toastTimer = null;
function showToast(msg) {
  const node = el("toast");
  node.textContent = msg;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 3000);
}

/* --------------------------------------------------------------------------
   Day Cobalt Sky <-> Night Starry Sky Toggle
   -------------------------------------------------------------------------- */
function applyTheme(theme) {
  const next = theme === "night" ? "night" : "day";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("kitaabie-theme", next);
  const meta = el("meta-theme-color");
  if (meta) meta.setAttribute("content", next === "night" ? "#0F142B" : "#3466F5");
}

function initTheme() {
  const saved = localStorage.getItem("kitaabie-theme");
  applyTheme(saved || "day"); // Default to joyful cobalt daylight sky!
  el("theme-toggle").addEventListener("click", () => {
    const curr = document.documentElement.getAttribute("data-theme");
    applyTheme(curr === "night" ? "day" : "night");
  });
}

/* --------------------------------------------------------------------------
   Hover / Focus Peek Card above the shelf
   -------------------------------------------------------------------------- */
function showPeek(book, spineColor) {
  if (!book) {
    state.activeBookId = null;
    el("peek-dot").style.background = "#ffffff";
    el("peek-title").textContent = "hover any spine";
    el("peek-meta").textContent = "tap to open";
    el("peek-remove").hidden = true;
    return;
  }
  state.activeBookId = book.id;
  el("peek-dot").style.background = spineColor;
  el("peek-title").textContent = book.title;
  const tag = book.is_sample ? "sample · " : "";
  el("peek-meta").textContent = `${tag}${book.author} · ${book.retention ?? 50}% ink`;
  el("peek-remove").hidden = false;
}

/* Step 3 hook — passes exact spine element so the book flies off the shelf! */
function openBook(bookId, chapterId = null, startTab = "read", sourceEl = null) {
  const book = state.library?.books.find((b) => b.id === bookId);
  if (!book) return;
  if (typeof window.openKitaabieBook === "function") {
    window.openKitaabieBook(book, chapterId, startTab, sourceEl);
  }
}

/* --------------------------------------------------------------------------
   Split books cleanly into 1 or 2 ledges based on screen width
   -------------------------------------------------------------------------- */
function chunkBooksForViewport(books) {
  const isPhone = window.innerWidth < 600;
  const maxPerRow = isPhone ? 5 : 14;
  if (books.length <= maxPerRow) return [books];
  const rows = [];
  for (let i = 0; i < books.length; i += maxPerRow) {
    rows.push(books.slice(i, i + maxPerRow));
  }
  return rows;
}

/* --------------------------------------------------------------------------
   Render the Standing Book Stack
   -------------------------------------------------------------------------- */
function renderShelf() {
  const stage = el("shelf-stage");
  const books = state.library?.books || [];
  const sampleCount = books.filter((b) => b.is_sample).length;
  el("clear-samples-btn").hidden = sampleCount === 0;

  const peekSlot = document.querySelector(".peek-slot");
  if (!books.length) {
    if (peekSlot) peekSlot.style.visibility = "hidden";
    el("shelf-summary").textContent = "an empty shelf waiting for its first book";
    stage.innerHTML = `
      <div class="empty-shelf">
        <p>add a photo, pdf, or excerpt to start stacking your books.</p>
        <div style="display:flex;flex-wrap:wrap;gap:0.65rem;justify-content:center;align-items:center">
          <button type="button" class="add-trigger" id="empty-add-btn">add first book</button>
          <button type="button" class="corner-icon-btn" id="restore-samples-btn" style="font-size:0.82rem;border:1px solid var(--sky-border)">load 3 samples</button>
        </div>
      </div>
      <div class="shelf-ledge"></div>
    `;
    el("empty-add-btn").addEventListener("click", openAddModal);
    el("restore-samples-btn").addEventListener("click", handleRestoreSamples);
    showPeek(null);
    return;
  }
  if (peekSlot) peekSlot.style.visibility = "visible";

  const dueCount = (state.library?.due_queue || []).length;
  el("shelf-summary").textContent = `${books.length} ${
    books.length === 1 ? "book" : "books"
  } stacked · ${dueCount} fading`;

  const rows = chunkBooksForViewport(books);
  const styleMap = new Map();

  stage.innerHTML = rows
    .map((row, rowIdx) => {
      const spinesHtml = row
        .map((book, idx) => {
          const globalIdx = rowIdx * 10 + idx;
          const s = getSpineStyle(book, globalIdx);
          styleMap.set(book.id, s);
          const chapters = book.chapters || [];
          const ret = book.retention ?? 50;
          const worstStatus = chapters.some((c) => c.status === "fading")
            ? "fading"
            : chapters.some((c) => c.status === "due")
              ? "due"
              : "fresh";
          const litPips = Math.max(1, Math.min(4, Math.round((ret / 100) * 4)));
          const pipsHtml = [1, 2, 3, 4]
            .map((n) => `<span class="pip ${n <= litPips ? "lit" : ""}"></span>`)
            .join("");
          const sticker =
            worstStatus === "fading" || worstStatus === "due"
              ? `<span class="spine-sticker ${worstStatus}" title="${worstStatus} · ${ret}% ink"></span>`
              : "";
          const lastName = (book.author || "")
            .trim()
            .split(/\s+/)
            .slice(-1)[0] || "";
          const isNew = state.newestBookId === book.id;
          const hasBookmark = chapters.some((c) => c.voice_bookmark && c.voice_bookmark.url);
          const flowerObj =
            typeof window.getSelectedFlower === "function"
              ? window.getSelectedFlower()
              : { file: "/assets/flowers/forget-me-not.png" };
          const flowerHtml = hasBookmark
            ? `<img src="${flowerObj.file}" alt="" class="spine-flower" aria-hidden="true" />`
            : "";

          return `
            <button
              type="button"
              class="spine ${isNew ? "is-new" : ""}"
              data-book-id="${escapeHtml(book.id)}"
              style="
                --spine-bg: ${s.bg};
                --spine-ink: ${s.ink};
                --spine-w: ${s.width}px;
                --spine-h: ${s.height}px;
                --spine-tilt: ${s.tilt}deg;
                --ink-fade: ${inkFade(ret)};
              "
              aria-label="${escapeHtml(book.title)} by ${escapeHtml(book.author)}, ${ret}% ink"
            >
              ${flowerHtml}
              ${sticker}
              <span class="spine-pips" aria-hidden="true">${pipsHtml}</span>
              <span class="spine-title">${escapeHtml(book.title)}</span>
              <span class="spine-author">${escapeHtml(lastName)}</span>
            </button>
          `;
        })
        .join("");

      return `
        <div class="shelf-row">
          <div class="spines-track">${spinesHtml}</div>
          <div class="shelf-ledge"></div>
        </div>
      `;
    })
    .join("");

  stage.querySelectorAll(".spine").forEach((btn) => {
    const id = btn.dataset.bookId;
    const book = books.find((b) => b.id === id);
    const s = styleMap.get(id);
    btn.addEventListener("mouseenter", () => showPeek(book, s.bg));
    btn.addEventListener("focus", () => showPeek(book, s.bg));
    btn.addEventListener("click", () => openBook(id, null, "read", btn));
  });

  // Reset newestBookId after pop-in finishes
  if (state.newestBookId) {
    setTimeout(() => {
      state.newestBookId = null;
    }, 700);
  }
}

/* --------------------------------------------------------------------------
   Render Quiet Ritual Links, Streak, Wax Pip & Fading Popover
   -------------------------------------------------------------------------- */
function renderMeta() {
  const lib = state.library;
  if (!lib) return;

  const due = lib.due_queue || [];
  el("due-count").textContent = String(due.length);
  el("streak-text").textContent = `${lib.profile?.streak_days || 0}d streak`;
  el("lang-count").textContent = `${state.languages.length || 12} languages`;

  const wax = el("wax-pip");
  if (lib.today_ritual?.wax_seal_earned) {
    wax.classList.add("sealed");
    wax.title = `Sealed today (${lib.today_ritual.reviewed_today} recall)`;
  } else {
    wax.classList.remove("sealed");
    wax.title = "Today's recall seal awaits";
  }

  // Quiet inline ritual whisper beneath the shelf
  const ritual = lib.today_ritual;
  const parts = [];
  if (ritual?.restore_page) {
    const r = ritual.restore_page;
    parts.push(`
      <button type="button" class="ritual-link" data-open-book="${escapeHtml(r.book_id)}" data-open-chapter="${escapeHtml(r.chapter_id)}" data-open-tab="recall">
        <span class="dot fading"></span>
        <span>restore: ${escapeHtml(r.chapter_title)}</span>
      </button>
    `);
  }
  if (ritual?.read_page) {
    const p = ritual.read_page;
    parts.push(`
      <button type="button" class="ritual-link" data-open-book="${escapeHtml(p.book_id)}" data-open-chapter="${escapeHtml(p.chapter_id)}" data-open-tab="read">
        <span class="dot fresh"></span>
        <span>read: ${escapeHtml(p.chapter_title)}</span>
      </button>
    `);
  }
  el("ritual-whisper").innerHTML = parts.join("");
  el("ritual-whisper")
    .querySelectorAll("[data-open-book]")
    .forEach((btn) =>
      btn.addEventListener("click", () =>
        openBook(btn.dataset.openBook, btn.dataset.openChapter, btn.dataset.openTab)
      )
    );

  // Due popover list
  const dueList = el("due-list");
  if (!due.length) {
    dueList.innerHTML = `<p style="margin:0.4rem 0;font-size:0.82rem;color:var(--modal-muted)">all ink is crisp right now.</p>`;
  } else {
    dueList.innerHTML = due
      .map(
        (d) => `
        <button type="button" class="due-item" data-open-book="${escapeHtml(d.book_id)}" data-open-chapter="${escapeHtml(d.chapter_id)}">
          <div>
            <strong>${escapeHtml(d.chapter_title)}</strong>
            <small>${escapeHtml(d.book_title)}</small>
          </div>
          <span class="due-pct">${d.retention}%</span>
        </button>
      `
      )
      .join("");
    dueList.querySelectorAll("[data-open-book]").forEach((btn) =>
      btn.addEventListener("click", () => {
        el("due-popover").hidden = true;
        openBook(btn.dataset.openBook, btn.dataset.openChapter, "recall");
      })
    );
  }
}

/* --------------------------------------------------------------------------
   API Calls
   -------------------------------------------------------------------------- */
async function loadHealth() {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Backend offline");
  const data = await res.json();
  state.languages = data.languages || [];
  el("book-language").innerHTML = state.languages
    .map(
      (l) =>
        `<option value="${escapeHtml(l.code)}">${escapeHtml(l.label)} — ${escapeHtml(
          l.native_label
        )}</option>`
    )
    .join("");
}

async function loadLibrary() {
  const res = await fetch("/api/library");
  if (!res.ok) throw new Error("Could not load shelf");
  state.library = await res.json();
  renderShelf();
  renderMeta();
}

async function handleDeleteBook(bookId) {
  const book = state.library?.books.find((b) => b.id === bookId);
  if (!book) return;
  if (!confirm(`remove "${book.title}" from your stack?`)) return;
  try {
    const res = await fetch(`/api/books/${encodeURIComponent(bookId)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("delete failed");
    showPeek(null);
    await loadLibrary();
    showToast(`removed "${book.title}"`);
  } catch (err) {
    showToast(err.message || "could not remove book");
  }
}

async function handleClearSamples() {
  if (!confirm("clear all sample books from your shelf?")) return;
  try {
    const res = await fetch("/api/books/samples", { method: "DELETE" });
    if (!res.ok) throw new Error("failed to clear samples");
    showPeek(null);
    await loadLibrary();
    showToast("sample books cleared");
  } catch (err) {
    showToast(err.message || "could not clear samples");
  }
}

async function handleRestoreSamples() {
  try {
    const res = await fetch("/api/books/restore-samples", { method: "POST" });
    if (!res.ok) throw new Error("failed to load samples");
    const data = await res.json();
    await loadLibrary();
    showToast(`loaded ${data.added_count} sample books`);
  } catch (err) {
    showToast(err.message || "could not load samples");
  }
}

/* --------------------------------------------------------------------------
   Add Book Modal
   -------------------------------------------------------------------------- */
function openAddModal() {
  el("add-modal").classList.add("open");
}

function closeAddModal() {
  el("add-modal").classList.remove("open");
}

function setIngestMode(mode) {
  state.ingestMode = mode;
  const isScan = mode === "scan";
  el("tab-scan").classList.toggle("active", isScan);
  el("tab-scan").setAttribute("aria-selected", String(isScan));
  el("tab-paste").classList.toggle("active", !isScan);
  el("tab-paste").setAttribute("aria-selected", String(!isScan));
  el("pane-scan").hidden = !isScan;
  el("pane-paste").hidden = isScan;
}

async function handleIngestSubmit(event) {
  event.preventDefault();
  const submitBtn = el("ingest-submit");
  const formData = new FormData();
  formData.append("title", el("book-title").value.trim());
  formData.append("author", el("book-author").value.trim());
  formData.append("language", el("book-language").value || "en-IN");

  if (state.ingestMode === "scan") {
    const file = el("book-file").files[0];
    if (!file) {
      showToast("pick a book page photo or pdf first");
      return;
    }
    formData.append("file", file);
  } else {
    const text = el("book-raw-text").value.trim();
    if (!text) {
      showToast("paste an excerpt first");
      return;
    }
    formData.append("raw_text", text);
  }

  submitBtn.disabled = true;
  submitBtn.textContent =
    state.ingestMode === "scan"
      ? "reading page with document ai..."
      : "stacking your book...";

  try {
    const res = await fetch("/api/books/ingest", {
      method: "POST",
      body: formData,
    });
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.detail || "upload failed");

    state.newestBookId = payload.book.id;
    el("ingest-form").reset();
    el("file-label").textContent = "snap a book page or pick a pdf";
    closeAddModal();
    await loadLibrary();
    showToast(`added "${payload.book.title}" to the stack`);
  } catch (err) {
    showToast(err.message || "could not add book");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "place book on shelf";
  }
}

/* --------------------------------------------------------------------------
   Events & Boot
   -------------------------------------------------------------------------- */
let resizeTimer = null;
function bindEvents() {
  el("open-add-modal").addEventListener("click", openAddModal);
  el("close-add-modal").addEventListener("click", closeAddModal);
  el("add-modal").addEventListener("click", (e) => {
    if (e.target.id === "add-modal") closeAddModal();
  });
  el("tab-scan").addEventListener("click", () => setIngestMode("scan"));
  el("tab-paste").addEventListener("click", () => setIngestMode("paste"));
  el("book-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    el("file-label").textContent = file
      ? file.name
      : "snap a book page or pick a pdf";
  });
  el("ingest-form").addEventListener("submit", handleIngestSubmit);
  el("clear-samples-btn").addEventListener("click", handleClearSamples);

  el("peek-remove").addEventListener("click", () => {
    if (state.activeBookId) handleDeleteBook(state.activeBookId);
  });

  el("due-toggle").addEventListener("click", () => {
    el("due-popover").hidden = !el("due-popover").hidden;
  });
  el("due-close").addEventListener("click", () => {
    el("due-popover").hidden = true;
  });

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.library) renderShelf();
    }, 140);
  });
}

async function init() {
  initTheme();
  startLocalClock();
  bindEvents();
  try {
    await Promise.all([loadHealth(), loadLibrary()]);
  } catch (err) {
    el("shelf-summary").textContent = "backend offline — start uvicorn";
    showToast("could not reach backend");
  }
}

init();
