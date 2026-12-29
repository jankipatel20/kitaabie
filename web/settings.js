/* ==========================================================================
   Kitaabie — Settings & Pressed Flower Bookmark Gallery
   Saves user preferences cleanly in localStorage (bookmark flower, default
   voice language, flip sound effects, day/night sky, 12h/24h clock format).
   ========================================================================== */

const PRESSED_FLOWERS = [
  { id: "forget-me-not", name: "forget-me-not", file: "/assets/flowers/forget-me-not.png" },
  { id: "golden-poppy", name: "golden poppy", file: "/assets/flowers/golden-poppy.png" },
  { id: "blush-rose", name: "blush rose", file: "/assets/flowers/blush-rose.png" },
  { id: "plum-hydrangea", name: "plum hydrangea", file: "/assets/flowers/plum-hydrangea.png" },
  { id: "violet-bloom", name: "violet bloom", file: "/assets/flowers/violet-bloom.png" },
  { id: "meadow-cosmos", name: "meadow cosmos", file: "/assets/flowers/meadow-cosmos.png" },
  { id: "cream-buttercup", name: "buttercup", file: "/assets/flowers/cream-buttercup.png" },
  { id: "chamomile-daisy", name: "chamomile", file: "/assets/flowers/chamomile-daisy.png" },
];

const PREFS_KEY = "kitaabie-prefs";

function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      flowerId: raw.flowerId || "forget-me-not",
      clock24: raw.clock24 !== undefined ? Boolean(raw.clock24) : true,
      defaultLanguage: raw.defaultLanguage || "hinglish",
    };
  } catch {
    return {
      flowerId: "forget-me-not",
      clock24: true,
      defaultLanguage: "hinglish",
    };
  }
}

window.kitaabiePrefs = loadPrefs();

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify(window.kitaabiePrefs));
}

window.getSelectedFlower = function getSelectedFlower() {
  const id = window.kitaabiePrefs?.flowerId || "forget-me-not";
  return PRESSED_FLOWERS.find((f) => f.id === id) || PRESSED_FLOWERS[0];
};

function syncFlowerEverywhere() {
  const flower = window.getSelectedFlower();
  // 1. Shelf spine peeking flowers
  document.querySelectorAll(".spine-flower").forEach((img) => {
    img.src = flower.file;
    img.alt = "";
  });
  // 2. Re-render open reader so pressed page flower & voice bookmark swap live!
  if (typeof readerState !== "undefined" && readerState.isOpen && typeof renderReader === "function") {
    renderReader();
  }
}

function renderSettingsModal() {
  const prefs = window.kitaabiePrefs;
  const isNight = document.documentElement.getAttribute("data-theme") === "night";
  const flipMuted = localStorage.getItem("kitaabie-flip-muted") === "1";

  const galleryHtml = PRESSED_FLOWERS.map(
    (f) => `
      <button
        type="button"
        class="flower-choice ${prefs.flowerId === f.id ? "active" : ""}"
        data-flower-id="${f.id}"
        aria-pressed="${prefs.flowerId === f.id}"
      >
        <div class="flower-thumb">
          <img src="${f.file}" alt="${f.name}" loading="lazy" />
        </div>
        <span>${f.name}</span>
      </button>`
  ).join("");

  const langs = (typeof state !== "undefined" && state.languages?.length)
    ? state.languages
    : [{ code: "hinglish", label: "Hinglish", native_label: "Hinglish" }];

  const activeLang =
    langs.find((l) => l.code === prefs.defaultLanguage) || langs[0];

  const langCardsHtml = langs
    .map(
      (l) => `
        <button
          type="button"
          class="settings-lang-card ${prefs.defaultLanguage === l.code ? "active" : ""}"
          data-lang-code="${escapeHtml(l.code)}"
          aria-pressed="${prefs.defaultLanguage === l.code}"
        >
          <span class="slc-native">${escapeHtml(l.native_label)}</span>
          <span class="slc-label">${escapeHtml(l.label)}</span>
        </button>`
    )
    .join("");

  const body = document.getElementById("settings-body");
  body.innerHTML = `
    <div class="settings-section">
      <div class="settings-label">pressed flower bookmark</div>
      <div class="flower-grid">${galleryHtml}</div>
    </div>

    <div class="settings-section">
      <div class="settings-label">default reading voice</div>
      <div class="settings-lang-picker" id="settings-lang-picker">
        <button
          type="button"
          class="settings-lang-trigger"
          id="setting-lang-trigger"
          aria-expanded="false"
        >
          <span class="slt-copy">
            <strong class="slt-native">${escapeHtml(activeLang.native_label)}</strong>
            <small class="slt-label">${escapeHtml(activeLang.label)}</small>
          </span>
          <svg class="slt-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        <div class="settings-lang-menu" id="setting-lang-menu" hidden>
          ${langCardsHtml}
        </div>
      </div>
    </div>

    <div class="settings-rows">
      <div class="settings-row">
        <div>
          <strong>sky theme</strong>
          <small>${isNight ? "starry indigo night" : "cobalt daylight & butter meadow"}</small>
        </div>
        <button type="button" class="setting-pill" id="setting-theme-btn">
          ${isNight ? "switch to day" : "switch to night"}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>page flip sound</strong>
          <small>${flipMuted ? "quiet mode" : "soft crisp paper rustle"}</small>
        </div>
        <button type="button" class="setting-pill" id="setting-sound-btn">
          ${flipMuted ? "off" : "on"}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>clock format</strong>
          <small>${prefs.clock24 ? "24-hour (15:17)" : "12-hour (3:17 pm)"}</small>
        </div>
        <button type="button" class="setting-pill" id="setting-clock-btn">
          ${prefs.clock24 ? "24h" : "12h"}
        </button>
      </div>
    </div>
  `;

  body.querySelectorAll("[data-flower-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.kitaabiePrefs.flowerId = btn.dataset.flowerId;
      savePrefs();
      syncFlowerEverywhere();
      renderSettingsModal();
      if (typeof window.kitaabieHaptic === "function") window.kitaabieHaptic(8);
      const picked = window.getSelectedFlower();
      if (typeof showToast === "function") {
        showToast(`pressed ${picked.name} into your books`);
      }
    });
  });

  const langPicker = document.getElementById("settings-lang-picker");
  const langTrigger = document.getElementById("setting-lang-trigger");
  const langMenu = document.getElementById("setting-lang-menu");
  if (langTrigger && langMenu && langPicker) {
    langTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = langMenu.hidden;
      langMenu.hidden = !willOpen;
      langPicker.classList.toggle("is-open", willOpen);
      langTrigger.setAttribute("aria-expanded", String(willOpen));
    });
    langMenu.querySelectorAll("[data-lang-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.langCode;
        window.kitaabiePrefs.defaultLanguage = code;
        savePrefs();
        if (typeof audioState !== "undefined") {
          audioState.language = code;
        }
        if (typeof window.kitaabieHaptic === "function") window.kitaabieHaptic(6);
        renderSettingsModal();
      });
    });
  }

  document.getElementById("setting-theme-btn").addEventListener("click", () => {
    const curr = document.documentElement.getAttribute("data-theme");
    if (typeof applyTheme === "function") applyTheme(curr === "night" ? "day" : "night");
    renderSettingsModal();
  });

  document.getElementById("setting-sound-btn").addEventListener("click", () => {
    const nextMuted = localStorage.getItem("kitaabie-flip-muted") !== "1";
    localStorage.setItem("kitaabie-flip-muted", nextMuted ? "1" : "0");
    if (typeof readerState !== "undefined") readerState.soundMuted = nextMuted;
    renderSettingsModal();
  });

  document.getElementById("setting-clock-btn").addEventListener("click", () => {
    window.kitaabiePrefs.clock24 = !window.kitaabiePrefs.clock24;
    savePrefs();
    if (typeof updateClockNow === "function") updateClockNow();
    renderSettingsModal();
  });
}

function openSettingsModal() {
  renderSettingsModal();
  document.getElementById("settings-modal").classList.add("open");
}

function closeSettingsModal() {
  document.getElementById("settings-modal").classList.remove("open");
}

function initSettings() {
  const trigger = document.getElementById("open-settings-btn");
  const closeBtn = document.getElementById("close-settings-btn");
  const backdrop = document.getElementById("settings-modal");

  if (trigger) trigger.addEventListener("click", openSettingsModal);
  if (closeBtn) closeBtn.addEventListener("click", closeSettingsModal);
  if (backdrop) {
    backdrop.addEventListener("click", (e) => {
      if (e.target.id === "settings-modal") closeSettingsModal();
    });
  }
  document.addEventListener("click", (e) => {
    const picker = document.getElementById("settings-lang-picker");
    const menu = document.getElementById("setting-lang-menu");
    const trigger = document.getElementById("setting-lang-trigger");
    if (picker && menu && !menu.hidden && !picker.contains(e.target)) {
      menu.hidden = true;
      picker.classList.remove("is-open");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    }
  });

  // Optional quiet guide (?) modal
  const guideTrigger = document.getElementById("open-guide-btn");
  const guideClose = document.getElementById("close-guide-btn");
  const guideBackdrop = document.getElementById("guide-modal");
  if (guideTrigger && guideBackdrop) {
    guideTrigger.addEventListener("click", () => {
      guideBackdrop.classList.add("open");
    });
  }
  if (guideClose && guideBackdrop) {
    guideClose.addEventListener("click", () => {
      guideBackdrop.classList.remove("open");
    });
  }
  if (guideBackdrop) {
    guideBackdrop.addEventListener("click", (e) => {
      if (e.target.id === "guide-modal") guideBackdrop.classList.remove("open");
    });
  }

  // Escape closes either sheet cleanly
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (backdrop?.classList.contains("open")) closeSettingsModal();
    if (guideBackdrop?.classList.contains("open")) guideBackdrop.classList.remove("open");
  });

  // Apply preferred default voice language once audio.js is loaded
  if (typeof audioState !== "undefined" && window.kitaabiePrefs.defaultLanguage) {
    audioState.language = window.kitaabiePrefs.defaultLanguage;
  }
  syncFlowerEverywhere();
}

document.addEventListener("DOMContentLoaded", initSettings);
